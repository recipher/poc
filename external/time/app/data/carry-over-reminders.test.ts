// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { doesNotCount } from "../lib/policies.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// The reminder (ADR 0074): a Worker is told once, 28 days before carried
// days would lapse, how many and by when. Each run reminds every
// Carry-over within 28 days of its expiry date, not yet expired and not
// yet reminded, whose carried days Standing Time off up to the expiry
// (Requested included) doesn't all use, putting its Event in the outbox
// and setting `reminded_at` in one transaction. The Carry-overs here are
// carried into 2027 from 1 January; with 3 months, their days may be used
// until 31 March, so they're due from 3 March.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const luka = worker("Luka Kovačević");
const oliver = worker("Oliver Bennett");
const hannah = worker("Hannah Price");
const lotte = worker("Lotte Peeters");
const tendai = worker("Tendai Moyo");
const mariana = worker("Mariana Quispe");
const sione = worker("Sione Taufa");
const aminata = worker("Aminata Diop");
const inigo = worker("Íñigo Fernández");
const valentina = worker("Valentina Rodríguez");
const andres = worker("Andrés Paredes");
// Left 31 March 2026.
const jose = worker("José Alvarado");
// Leaves 31 March 2027.
const kenji = worker("Kenji Watanabe");
const grace = worker("Grace Nakato");

const policies = createPoliciesData(db, alice, memoryPublisher());

let annual: { id: string };

/** A Carry-over of Annual leave into 2027, as `makeCarryOvers` stores one. */
async function carried(
  who: { id: string },
  {
    days = 5,
    leftOver = days,
    cap = 5,
    expiryMonths = 3,
    deficitCarries = false,
    anchor = "2027-01-01",
    typeId = annual.id,
  }: {
    days?: number;
    leftOver?: number;
    cap?: number | null;
    expiryMonths?: number | null;
    deficitCarries?: boolean;
    anchor?: string;
    typeId?: string;
  } = {},
) {
  const id = newId();
  await db
    .insertInto("carryOvers")
    .values({
      id,
      workerId: who.id,
      typeId,
      yearFirstDay: `${Number(anchor.slice(0, 4)) - 1}${anchor.slice(4)}`,
      yearLastDay: sql<string>`${anchor}::date - 1`,
      anchor,
      cap,
      expiryMonths,
      deficitCarries,
      allowance: 25,
      leftOver,
      days,
    })
    .execute();
  return id;
}

/** Asks for Annual leave from `firstDay` to `lastDay`, that day. */
async function asks(
  who: { id: string; name: string; email: string },
  firstDay: string,
  lastDay = firstDay,
) {
  const added = await createTimeOffData(
    db,
    { id: `auth0|${who.name}`, name: who.name, email: who.email },
    memoryPublisher(),
  ).addTimeOff(
    {
      workerId: who.id,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    firstDay,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

/** The Carry-overs with `ids` reminded, by id. */
async function remindedOf(ids: readonly string[]) {
  const rows = await db
    .selectFrom("carryOvers")
    .select(["id", "remindedAt"])
    .where("id", "in", ids)
    .execute();
  return Object.fromEntries(
    rows.map((row) => [row.id, row.remindedAt !== null]),
  );
}

/** The `Carry-over expiring` Events in the outbox, by Carry-over. */
async function reminders() {
  const rows = await db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .where("detailType", "=", "Carry-over expiring")
    .execute();
  return rows.map(({ detail }) => detail as Record<string, unknown>);
}

/** Who the `Carry-over expiring` Events in the outbox are for, and how many days. */
async function remindedWorkers() {
  return (await reminders())
    .map(({ workerId, unusedDays }) => ({ workerId, unusedDays }))
    .sort((a, b) => String(a.workerId).localeCompare(String(b.workerId)));
}

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(id, annual.id, {
    approval: true,
    backdating: "none",
    counting: {
      per: "leaveYear",
      allowance: 25,
      carryOver: {
        cap: 5,
        expiryMonths: 3,
        deficitCarries: false,
        protectedBy: [],
      },
    },
  });
});

beforeEach(async () => {
  await db.deleteFrom("outbox").execute();
});

describe("Reminding a Worker before carried days lapse", () => {
  it("reminds a Carry-over 28 days before its expiry date, with its unused days and last usable day", async () => {
    const id = await carried(luka);

    expect(await remindCarryOvers(db, "2027-03-02")).toBe(0);
    expect(await reminders()).toEqual([]);

    expect(await remindCarryOvers(db, "2027-03-03")).toBe(1);
    expect(await reminders()).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: { id: "system", name: "System", email: "" },
        carryOverId: id,
        workerId: luka.id,
        typeId: annual.id,
        typeName: "Annual leave",
        unusedDays: 5,
        lastDay: "2027-03-31",
      },
    ]);
  });

  it("counts all Standing Time off up to and including the expiry date as use, Requested included", async () => {
    // Oliver uses 3 of his 5 days: 2 in February, the last day, and not 1 April.
    const olivers = await carried(oliver);
    await asks(oliver, "2027-02-01", "2027-02-02");
    await asks(oliver, "2027-03-31");
    await asks(oliver, "2027-04-01");
    // Hannah's asked for both of hers, on the last two days.
    const hannahs = await carried(hannah, { days: 2 });
    await asks(hannah, "2027-03-30", "2027-03-31");

    expect(await remindCarryOvers(db, "2027-03-10")).toBe(1);

    expect(await remindedWorkers()).toEqual([
      { workerId: oliver.id, unusedDays: 2 },
    ]);
    expect(await remindedOf([olivers, hannahs])).toEqual({
      [olivers]: true,
      [hannahs]: false,
    });
  });

  it("reminds none of a deficit, nothing carried, days that never expire or have expired, or a Worker who has left or is Archived", async () => {
    const none = [
      await carried(lotte, {
        days: -2,
        cap: null,
        expiryMonths: null,
        deficitCarries: true,
      }),
      await carried(tendai, {
        days: 0,
        leftOver: 3,
        cap: null,
        expiryMonths: null,
      }),
      await carried(mariana, { cap: 10, expiryMonths: null }),
      // Usable until 28 February.
      await carried(sione, { expiryMonths: 2 }),
      await carried(jose),
      await carried(aminata),
    ];
    await sql`update worker_copies set archived = true where id = ${aminata.id}`.execute(
      owner,
    );
    // Kenji leaves on the last day his carried days may be used: he hasn't left.
    const kenjis = await carried(kenji);

    await remindCarryOvers(db, "2027-03-11");

    expect(await remindedWorkers()).toEqual([
      { workerId: kenji.id, unusedDays: 5 },
    ]);
    expect(Object.values(await remindedOf(none))).toEqual(
      none.map(() => false),
    );
    expect(await remindedOf([kenjis])).toEqual({ [kenjis]: true });
  });

  it("reminds none of a Type that no longer counts against an Entitlement in the Worker's Effective Policy, as it adds to nothing", async () => {
    const added = await policies.addType({
      name: "Study leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Study leave was refused");
    const study = added.value;
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, study.id, {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 10,
        carryOver: {
          cap: 5,
          expiryMonths: 3,
          deficitCarries: false,
          protectedBy: [],
        },
      },
    });
    const graces = await carried(grace, { typeId: study.id });
    await policies.setPolicyType(id, study.id, {
      approval: true,
      backdating: "none",
      counting: doesNotCount,
    });

    expect(await remindCarryOvers(db, "2027-03-11")).toBe(0);
    expect(await remindedOf([graces])).toEqual({ [graces]: false });
  });

  it("reminds each once: a second run sends nothing more", async () => {
    expect(await remindCarryOvers(db, "2027-03-12")).toBe(0);
    expect(await reminders()).toEqual([]);
  });

  it("sets reminded_at as no Change", async () => {
    const changes = await db
      .selectFrom("history")
      .select("id")
      .where("recordKind", "=", "carry-over")
      .execute();
    const { version } = await db
      .selectFrom("carryOvers")
      .select("version")
      .where("workerId", "=", luka.id)
      .executeTakeFirstOrThrow();

    expect(changes).toEqual([]);
    expect(version).toBe(1);
  });

  it("never reminds again one fixed again after its reminder", async () => {
    await sql`
      update carry_overs
      set left_over = 4.5, days = 4.5, version = version + 1, fixed_at = now()
      where worker_id = ${luka.id}`.execute(owner);

    expect(await remindCarryOvers(db, "2027-03-13")).toBe(0);
    expect(await reminders()).toEqual([]);
  });

  it("reminds on the next run a Carry-over made late inside the window, or due while no run did", async () => {
    // Usable until 30 April, so due from 2 April.
    const valentinas = await carried(valentina, { anchor: "2027-02-01" });
    expect(await remindCarryOvers(db, "2027-03-25")).toBe(0);
    const inigos = await carried(inigo);

    // No run from 26 March to 19 April.
    expect(await remindCarryOvers(db, "2027-03-26")).toBe(1);
    expect(await remindCarryOvers(db, "2027-04-20")).toBe(1);

    expect(
      (await reminders()).map(({ carryOverId, lastDay }) => ({
        carryOverId,
        lastDay,
      })),
    ).toEqual([
      { carryOverId: inigos, lastDay: "2027-03-31" },
      { carryOverId: valentinas, lastDay: "2027-04-30" },
    ]);
  });

  it("logs a Carry-over's failure, reminds the rest, then fails, and the next run reminds it", async () => {
    const andress = await carried(andres, { anchor: "2027-02-01" });
    const lukas = await carried(luka, { anchor: "2027-02-01" });
    await sql`
      create function refuse_andres() returns trigger language plpgsql as $$
      begin
        if new.worker_id = ${sql.lit(andres.id)} then
          raise exception 'Andrés refused';
        end if;
        return new;
      end $$`.execute(owner);
    await sql`
      create trigger refuse_andres before update on carry_overs
      for each row execute function refuse_andres()`.execute(owner);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(remindCarryOvers(db, "2027-04-21")).rejects.toThrow(
      "Couldn't remind 1 Carry-over, after reminding 1",
    );
    expect(error).toHaveBeenCalledWith(
      `Couldn't remind Carry-over ${andress}`,
      expect.objectContaining({ message: "Andrés refused" }),
    );
    expect(await remindedOf([andress, lukas])).toEqual({
      [andress]: false,
      [lukas]: true,
    });
    expect(await remindedWorkers()).toEqual([
      { workerId: luka.id, unusedDays: 5 },
    ]);
    error.mockRestore();

    await sql`drop trigger refuse_andres on carry_overs`.execute(owner);
    expect(await remindCarryOvers(db, "2027-04-22")).toBe(1);
  });
});
