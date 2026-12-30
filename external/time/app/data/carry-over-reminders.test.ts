// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { expiryDateOf } from "../lib/carry-overs.ts";
import { doesNotCount } from "../lib/policies.ts";
import { countQueries } from "../test/count-queries.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { extendCarryOver } from "./carry-over-extensions.server.ts";
import {
  countExpiringCarryOvers,
  remindCarryOvers,
} from "./carry-over-reminders.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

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
const jose = worker("José Alvarado");
const kenji = worker("Kenji Watanabe");
const grace = worker("Grace Nakato");

const policies = createPoliciesData(db, alice, memoryPublisher());

let annual: { id: string };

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
      deficitCarries,
      allowance: 25,
      leftOver,
      deficit: Math.min(days, 0),
    })
    .execute();
  await db
    .insertInto("carryOverTierParts")
    .values({
      carryOverId: id,
      tier: 1,
      cap: cap === null ? null : String(cap),
      expiryMonths,
      useBy: expiryDateOf(anchor, expiryMonths),
      days: String(Math.max(days, 0)),
    })
    .execute();
  return id;
}

/** Asks for Annual leave from `firstDay` to `lastDay`, that day. */
async function asks(
  who: { id: string; name: string; email: string },
  firstDay: string,
  lastDay = firstDay,
  typeId = annual.id,
) {
  const added = await createTimeOffData(
    db,
    { id: `auth0|${who.name}`, name: who.name, email: who.email },
    memoryPublisher(),
  ).addTimeOff(
    {
      workerId: who.id,
      typeId,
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

/** The Carry-overs with `ids` reminded, by id: their first Tier part's mark. */
async function remindedOf(ids: readonly string[]) {
  const rows = await db
    .selectFrom("carryOverTierParts")
    .select(["carryOverId", "remindedAt"])
    .where("carryOverId", "in", ids)
    .where("tier", "=", 1)
    .execute();
  return Object.fromEntries(
    rows.map((row) => [row.carryOverId, row.remindedAt !== null]),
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
  await policies.setPolicyType(
    id,
    annual.id,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    setUpDay,
  );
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
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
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

    await remindCarryOvers(db, "2027-03-11");

    expect(await remindedWorkers()).toEqual([]);
    expect(Object.values(await remindedOf(none))).toEqual(
      none.map(() => false),
    );
  });

  it("reminds a Worker working their notice only of days that lapse before their Leaving date", async () => {
    // His Leaving date is 31 March, the last day these may be used.
    const kenjis = await carried(kenji);
    const leaves = (leavingDate: string | null) =>
      sql`update worker_copies set leaving_date = ${leavingDate} where id = ${kenji.id}`.execute(
        owner,
      );

    expect(await remindCarryOvers(db, "2027-03-11")).toBe(0);
    expect(await countExpiringCarryOvers(db, kenji.id, "2027-03-11")).toBe(0);

    await leaves("2027-03-20");
    expect(await remindCarryOvers(db, "2027-03-11")).toBe(0);

    await leaves("2027-04-01");
    expect(await countExpiringCarryOvers(db, kenji.id, "2027-03-11")).toBe(1);
    expect(await remindCarryOvers(db, "2027-03-11")).toBe(1);
    expect(await remindedWorkers()).toEqual([
      { workerId: kenji.id, unusedDays: 5 },
    ]);
    expect(await remindedOf([kenjis])).toEqual({ [kenjis]: true });
    await leaves("2027-03-31");
  });

  it("reminds none of a Type that no longer counts against an Entitlement in the Worker's Effective Policy, as it adds to nothing", async () => {
    const added = await policies.addType({
      name: "Study leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Study leave was refused");
    const study = added.value;
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      study.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 10,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    const graces = await carried(grace, { typeId: study.id });
    await policies.setPolicyType(
      id,
      study.id,
      {
        approval: true,
        backdating: "none",
        counting: doesNotCount,
      },
      setUpDay,
    );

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
      set left_over = 4.5, version = version + 1, fixed_at = now()
      where worker_id = ${luka.id}`.execute(owner);
    await sql`
      update carry_over_tier_parts set days = 4.5
      from carry_overs
      where carry_overs.id = carry_over_id
        and carry_overs.worker_id = ${luka.id}`.execute(owner);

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
        if new.carry_over_id = ${sql.lit(andress)} then
          raise exception 'Andrés refused';
        end if;
        return new;
      end $$`.execute(owner);
    await sql`
      create trigger refuse_andres before update on carry_over_tier_parts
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

    await sql`drop trigger refuse_andres on carry_over_tier_parts`.execute(
      owner,
    );
    expect(await remindCarryOvers(db, "2027-04-22")).toBe(1);
  });
});

describe("Reminding each part of Protected days", () => {
  const catalina = worker("Catalina Muñoz");
  const sofia = worker("Sofía Morales");
  const sefo = worker("Sefo Tuilagi");
  const youssef = worker("Youssef Mansour");
  const camille = worker("Camille Lefèvre");

  let maternity: { id: string };
  let sickness: { id: string };

  beforeAll(async () => {
    const add = async (name: string, family: "leave" | "absence") => {
      const added = await policies.addType({ name, family });
      if (!added.ok) throw new Error(`${name} was refused`);
      return added.value;
    };
    maternity = await add("Maternity leave", "leave");
    sickness = await add("Sickness", "absence");
  });

  /**
   * A Carry-over of Annual leave into the year from `anchor` holding
   * `parts`, beside `days` carried by the ordinary rule, as
   * `makeCarryOvers` stores one: its id and its parts' ids.
   */
  async function protectedFor(
    who: { id: string },
    parts: readonly {
      /** The protecting Type's id, or `null` for ordinary days passing through. */
      typeId: string | null;
      days: number;
      useBy: string | null;
      passing?: boolean;
      /** The first day of the Leave year the days came from. */
      carriedFrom?: string;
      remindedAt?: Date;
    }[],
    {
      days = 0,
      anchor = "2027-01-01",
      expiryMonths = 3,
    }: { days?: number; anchor?: string; expiryMonths?: number } = {},
  ) {
    const kept = parts.reduce((total, part) => total + part.days, 0);
    const id = await carried(who, {
      days,
      leftOver: days + kept,
      anchor,
      expiryMonths,
    });
    await db
      .updateTable("carryOvers")
      .set({ protectedDays: String(kept) })
      .where("id", "=", id)
      .execute();
    const partIds: string[] = [];
    for (const part of parts) {
      const partId = newId();
      partIds.push(partId);
      await db
        .insertInto("carryOverProtectedDays")
        .values({
          id: partId,
          carryOverId: id,
          protectorTypeId: part.typeId,
          passing: part.passing ?? false,
          expiryMonths: part.useBy === null ? null : 12,
          useBy: part.useBy,
          carriedFrom:
            part.carriedFrom ??
            `${Number(anchor.slice(0, 4)) - 1}${anchor.slice(4)}`,
          ...(part.passing
            ? {}
            : { covered: String(part.days), coveredInWeeks: "0" }),
          days: String(part.days),
          remindedAt: part.remindedAt ?? null,
        })
        .execute();
    }
    return { id, partIds };
  }

  /** The parts with `ids` reminded, by id. */
  async function partsRemindedOf(ids: readonly string[]) {
    const rows = await db
      .selectFrom("carryOverProtectedDays")
      .select(["id", "remindedAt"])
      .where("id", "in", ids)
      .execute();
    return Object.fromEntries(
      rows.map((row) => [row.id, row.remindedAt !== null]),
    );
  }

  it("reminds each part 28 days before its use-by date, naming the Type that protected it and the year it came from, apart from the ordinary days", async () => {
    // 5 carried to 31 March, 20 protected by Maternity leave to 31
    // December; 2 days in February use the ordinary days, 3 in December
    // the Protected ones, as the soonest to lapse go first.
    const { id, partIds } = await protectedFor(
      catalina,
      [{ typeId: maternity.id, days: 20, useBy: "2027-12-31" }],
      { days: 5 },
    );
    await asks(catalina, "2027-02-01", "2027-02-02");
    await asks(catalina, "2027-12-06", "2027-12-08");

    expect(await remindCarryOvers(db, "2027-03-03")).toBe(1);
    expect(await reminders()).toEqual([
      expect.not.objectContaining({ protectedBy: expect.anything() }),
    ]);
    await db.deleteFrom("outbox").execute();

    expect(await remindCarryOvers(db, "2027-12-02")).toBe(0);
    expect(await remindCarryOvers(db, "2027-12-03")).toBe(1);
    expect(await reminders()).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: { id: "system", name: "System", email: "" },
        carryOverId: id,
        workerId: catalina.id,
        typeId: annual.id,
        typeName: "Annual leave",
        unusedDays: 17,
        lastDay: "2027-12-31",
        protectedBy: "Maternity leave",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      },
    ]);
    expect(await partsRemindedOf(partIds)).toEqual({ [partIds[0]!]: true });

    expect(await remindCarryOvers(db, "2027-12-04")).toBe(0);
  });
  it("reminds a part once only, when it passes into the next Carry-over between two runs", async () => {
    // 4 days protected by Sickness to 10 January 2028, in the Carry-over
    // into 2027; 2 days booked in January 2028 will use them before then.
    const into2027 = await protectedFor(sofia, [
      { typeId: sickness.id, days: 4, useBy: "2028-01-10" },
    ]);
    await asks(sofia, "2028-01-04", "2028-01-05");

    expect(await remindCarryOvers(db, "2027-12-12")).toBe(0);
    expect(await remindCarryOvers(db, "2027-12-13")).toBe(1);
    expect(await reminders()).toEqual([
      expect.objectContaining({
        carryOverId: into2027.id,
        workerId: sofia.id,
        unusedDays: 2,
        lastDay: "2028-01-10",
        protectedBy: "Sickness",
      }),
    ]);

    // Then it passes into the Carry-over into 2028.
    const into2028 = await protectedFor(
      sofia,
      [
        {
          typeId: sickness.id,
          days: 4,
          useBy: "2028-01-10",
          passing: true,
          carriedFrom: "2026-01-01",
        },
      ],
      { anchor: "2028-01-01" },
    );
    expect(await remindCarryOvers(db, "2028-01-02")).toBe(0);
    expect(await partsRemindedOf(into2028.partIds)).toEqual({
      [into2028.partIds[0]!]: false,
    });
  });

  it("reminds a part once only, as the latest Carry-over it passed into, when it passed before its first reminder", async () => {
    const into2027 = await protectedFor(sefo, [
      { typeId: sickness.id, days: 3, useBy: "2028-01-20" },
    ]);
    const into2028 = await protectedFor(
      sefo,
      [
        {
          typeId: sickness.id,
          days: 3,
          useBy: "2028-01-20",
          passing: true,
          carriedFrom: "2026-01-01",
        },
      ],
      { anchor: "2028-01-01" },
    );

    expect(await remindCarryOvers(db, "2028-01-02")).toBe(1);
    expect(await reminders()).toEqual([
      expect.objectContaining({
        carryOverId: into2028.id,
        unusedDays: 3,
        lastDay: "2028-01-20",
        protectedBy: "Sickness",
      }),
    ]);
    expect(
      await partsRemindedOf([...into2027.partIds, ...into2028.partIds]),
    ).toEqual({
      [into2027.partIds[0]!]: true,
      [into2028.partIds[0]!]: true,
    });
    expect(await remindCarryOvers(db, "2028-01-03")).toBe(0);
  });

  it("reminds no part kept for good, all used, or keeping nothing", async () => {
    const { partIds } = await protectedFor(youssef, [
      { typeId: sickness.id, days: 5, useBy: null },
      { typeId: maternity.id, days: 2, useBy: "2027-12-31" },
    ]);
    await asks(youssef, "2027-11-01", "2027-11-02");
    const nothing = await protectedFor(camille, [
      { typeId: maternity.id, days: 0, useBy: "2027-12-31" },
    ]);

    expect(await remindCarryOvers(db, "2027-12-10")).toBe(0);
    expect(
      Object.values(await partsRemindedOf([...partIds, ...nothing.partIds])),
    ).toEqual([false, false, false]);
  });
});

describe("Reminding each Tier part on its own (ADR 0088)", () => {
  // Days carried by the ordinary rule for 15 months out of 2026 may be used
  // until 31 March 2028, so they outlast 2027 and pass into the Carry-over
  // into 2028 with their date, as a part with no protecting Type. Each is
  // reminded once, 28 days before its use-by date, naming the year it came
  // from, however many Carry-overs it has passed into.
  const callum = worker("Callum Reid");
  const aoife = worker("Aoife Byrne");
  const emily = worker("Emily Carter");

  /** Days carried out of 2026 for 15 months, passed into the Carry-over into 2028. */
  async function passedThrough(
    who: { id: string },
    { remindedAt }: { remindedAt?: Date } = {},
  ) {
    const into2027 = await carried(who, { expiryMonths: 15 });
    if (remindedAt) {
      await db
        .updateTable("carryOverTierParts")
        .set({ remindedAt })
        .where("carryOverId", "=", into2027)
        .execute();
    }
    const kept = 5;
    const into2028 = await carried(who, {
      days: 0,
      leftOver: kept,
      anchor: "2028-01-01",
    });
    await db
      .updateTable("carryOvers")
      .set({ protectedDays: String(kept) })
      .where("id", "=", into2028)
      .execute();
    const partId = newId();
    await db
      .insertInto("carryOverProtectedDays")
      .values({
        id: partId,
        carryOverId: into2028,
        protectorTypeId: null,
        passing: true,
        carriedFrom: "2026-01-01",
        expiryMonths: 15,
        useBy: "2028-03-31",
        days: String(kept),
        remindedAt: remindedAt ?? null,
      })
      .execute();
    return { into2027, into2028, partId };
  }

  /** Whether each of the Tier parts of the Carry-overs with `ids`, and the parts with `partIds`, is reminded. */
  async function marksOf(ids: readonly string[], partIds: readonly string[]) {
    const tierParts = await db
      .selectFrom("carryOverTierParts")
      .select(["carryOverId as id", "remindedAt"])
      .where("carryOverId", "in", ids)
      .execute();
    const parts = await db
      .selectFrom("carryOverProtectedDays")
      .select(["id", "remindedAt"])
      .where("id", "in", partIds)
      .execute();
    return Object.fromEntries(
      [...tierParts, ...parts].map((row) => [row.id, row.remindedAt !== null]),
    );
  }

  it("reminds days that passed through once, as the latest Carry-over they passed into, naming the year they came from", async () => {
    const { into2027, into2028, partId } = await passedThrough(callum);
    // 2 of the 5 used in February 2028, before they lapse.
    await asks(callum, "2028-02-01", "2028-02-02");

    expect(await remindCarryOvers(db, "2028-03-02")).toBe(0);
    expect(await remindCarryOvers(db, "2028-03-03")).toBe(1);
    expect(await reminders()).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: { id: "system", name: "System", email: "" },
        carryOverId: into2028,
        workerId: callum.id,
        typeId: annual.id,
        typeName: "Annual leave",
        unusedDays: 3,
        lastDay: "2028-03-31",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      },
    ]);
    expect(await marksOf([into2027], [partId])).toEqual({
      [into2027]: true,
      [partId]: true,
    });

    await db.deleteFrom("outbox").execute();
    expect(await remindCarryOvers(db, "2028-03-04")).toBe(0);
    expect(await reminders()).toEqual([]);
  });

  it("reminds none of days that passed through already reminded in the Carry-over they came from", async () => {
    const { into2028, partId } = await passedThrough(aoife, {
      remindedAt: new Date("2027-12-20T00:05:00Z"),
    });
    // The mark passing on with them was lost: the Tier part's still holds.
    await db
      .updateTable("carryOverProtectedDays")
      .set({ remindedAt: null })
      .where("id", "=", partId)
      .execute();

    expect(await remindCarryOvers(db, "2028-03-03")).toBe(0);
    expect(await reminders()).toEqual([]);
    expect(await marksOf([into2028], [partId])).toEqual({
      [into2028]: false,
      [partId]: false,
    });
  });

  it("counts the next year's use of days that outlast their year, when reminded before they pass into its Carry-over", async () => {
    // 13 months: out of 2026, to use by 31 January 2028, reminded from 3
    // January, before the Carry-over into 2028 is made; 2 of the 5 used on
    // 4 and 5 January.
    const id = await carried(emily, { expiryMonths: 13 });
    await asks(emily, "2028-01-04", "2028-01-05");

    expect(await remindCarryOvers(db, "2028-01-03")).toBe(1);
    expect(await reminders()).toEqual([
      expect.objectContaining({
        carryOverId: id,
        workerId: emily.id,
        unusedDays: 3,
        lastDay: "2028-01-31",
        carriedFromYear: 2026,
        carriedFrom: { firstDay: "2026-01-01", lastDay: "2026-12-31" },
      }),
    ]);
  });

  it("reminds none of days that outlast their year where the Worker leaves by their use-by date", async () => {
    // To use by 31 January 2028, in the Leave year after the one they're in.
    const grace = worker("Grace Nakato");
    await carried(grace, { expiryMonths: 13 });
    const leaves = (leavingDate: string | null) =>
      sql`update worker_copies set leaving_date = ${leavingDate} where id = ${grace.id}`.execute(
        owner,
      );

    await leaves("2028-01-31");
    expect(await countExpiringCarryOvers(db, grace.id, "2028-01-03")).toBe(0);
    expect(await remindCarryOvers(db, "2028-01-03")).toBe(0);

    await leaves("2028-02-01");
    expect(await remindCarryOvers(db, "2028-01-03")).toBe(1);
    expect(await remindedWorkers()).toEqual([
      { workerId: grace.id, unusedDays: 5 },
    ]);
    await leaves(null);
  });

  it("counts what the year's own days take by the Step the Service date gives", async () => {
    // 25 days, or 30 at 10 years: started in 2026, credited with service
    // from 2010. Of 27 days off in 2027 the year's own 30 cover them all, so
    // none of the 5 carried for 13 months is used before they lapse.
    const daniel = worker("Daniel Okafor");
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-01-05", serviceDate: "2010-01-04" })
      .where("id", "=", daniel.id)
      .execute();
    const added = await policies.addType({
      name: "Stepped leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Stepped leave was refused");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 120, allowance: 30 }],
          },
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 13 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    const typeId = added.value.id;
    await carried(daniel, { expiryMonths: 13, typeId });
    await asks(daniel, "2027-07-05", "2027-08-10", typeId);

    expect(await remindCarryOvers(db, "2028-01-03")).toBe(1);
    expect(await reminders()).toEqual([
      expect.objectContaining({ workerId: daniel.id, unusedDays: 5 }),
    ]);
  });
});

describe("Reminding of days that outlast a Leave year with paused days (ADR 0097)", () => {
  // 24 days of Accrued leave a year on monthly Accrual, paused by Parental
  // leave: all June 2027 takes 2 off, so 2027's own are 22. 5 days are
  // carried into it, used only once those are.
  const usingAll = {
    id: "01KH0000000000000000WR0001",
    name: "Using All",
    email: "usingall@example.com",
  };
  const extended = {
    id: "01KH0000000000000000WR0002",
    name: "Extended Worker",
    email: "extended@example.com",
  };
  // Off for 10 days of June alone, which take 0.67 off.
  const partly = {
    id: "01KH0000000000000000WR0003",
    name: "Partly Paused",
    email: "partly@example.com",
  };
  let accrued: string;

  /** The days unused in the reminders in the outbox for `who`. */
  const unusedToldTo = async (who: { id: string }) =>
    (await remindedWorkers())
      .filter(({ workerId }) => workerId === who.id)
      .map(({ unusedDays }) => unusedDays);

  beforeAll(async () => {
    await owner
      .insertInto("workerCopies")
      .values(
        [usingAll, extended, partly].map((who) => ({
          ...who,
          role: "Apprentice",
          status: "Active",
          location: "Nukuʻalofa",
          country: "TO" as const,
          region: null,
          startDate: "2020-01-06",
          accountId: null,
          payGroupId: null,
          archived: false,
          version: 1,
        })),
      )
      .execute();
    const added = [];
    for (const name of ["Parental leave", "Accrued leave"]) {
      const type = await policies.addType({ name, family: "leave" });
      if (!type.ok) throw new Error(`${name} was refused`);
      added.push(type.value.id);
    }
    const [parental, accruedId] = added as [string, string];
    accrued = accruedId;
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      parental,
      {
        approval: false,
        backdating: "unlimited",
        counting: doesNotCount,
      },
      setUpDay,
    );
    const set = await policies.setPolicyType(
      id,
      accrued,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 24,
          accrual: "monthly",
          pausedBy: [parental],
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 13 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
    for (const who of [usingAll, extended]) {
      await asks(who, "2027-06-01", "2027-06-30", parental);
    }
    await asks(partly, "2027-06-01", "2027-06-10", parental);
  });

  /** 5 days carried by `who`, to use by 31 December, extended to 10 January 2028. */
  async function carriedPastTheYear(who: { id: string }) {
    const carryOverId = await carried(who, {
      expiryMonths: 12,
      typeId: accrued,
    });
    const extending = await extendCarryOver(db, alice, {
      workerId: who.id,
      typeId: accrued,
      carryOverId,
      part: { tier: 1, partId: null },
      extensionDays: 10,
      reason: "Karenz",
    });
    expect(extending).toEqual({ ok: true });
  }

  it("counts those used once the paused days cut the year's own", async () => {
    // Of 23 days off in 2027, the year's own cover 22, so 1 of the 5 is used.
    await carriedPastTheYear(extended);
    await asks(extended, "2027-07-05", "2027-08-04", accrued);

    await remindCarryOvers(db, "2027-12-20");

    expect(await unusedToldTo(extended)).toEqual([4]);
  });

  it("tells half days, as the year's end will leave them, where the paused days cut a fraction", async () => {
    // Of 24 days off in 2027, the year's own cover 23.33, rounded up to 23.5
    // at its end, so 0.5 of the 5 is used.
    await carriedPastTheYear(partly);
    await asks(partly, "2027-07-05", "2027-08-05", accrued);

    await remindCarryOvers(db, "2027-12-20");

    expect(await unusedToldTo(partly)).toEqual([4.5]);
  });

  it("reminds none of days all used in the year since closed", async () => {
    // To use by 31 January 2028. 27 days off in 2027 use its own 22 and all
    // 5 carried, so nothing passes into the Carry-over into 2028.
    await carried(usingAll, { expiryMonths: 13, typeId: accrued });
    await asks(usingAll, "2027-07-05", "2027-08-10", accrued);
    await makeCarryOvers(db, "2028-01-01");
    expect(
      await db
        .selectFrom("carryOvers")
        .select(["leftOver", "pausedBy"])
        .where("workerId", "=", usingAll.id)
        .where("typeId", "=", accrued)
        .where("anchor", "=", "2028-01-01")
        .executeTakeFirstOrThrow(),
    ).toMatchObject({ leftOver: "0.0", pausedBy: [expect.any(String)] });

    expect(await countExpiringCarryOvers(db, usingAll.id, "2028-01-03")).toBe(
      0,
    );
    await remindCarryOvers(db, "2028-01-03");
    expect(await unusedToldTo(usingAll)).toEqual([]);
  });

  it("counts a Worker's in as many queries for two Types as for one", async () => {
    const sanne = worker("Sanne Visser");
    const counted = () =>
      countQueries(db, (on) =>
        countExpiringCarryOvers(on, sanne.id, "2027-03-10"),
      );
    await carried(sanne);
    const one = await counted();
    await carried(sanne, { typeId: accrued });
    const two = await counted();

    expect([one.value, two.value]).toEqual([1, 2]);
    expect(two.queries).toBe(one.queries);
  });
});
