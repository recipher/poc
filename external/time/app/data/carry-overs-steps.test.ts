// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  type CarryOverRule,
  type DayUnit,
  type TypeSettings,
  unlimited,
} from "../lib/policies.ts";
import type { Steps } from "../lib/steps.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Carry-over keeps the Steps its Leave year closed by (ADR 0105), so a
// corrected Start date, Service date or Leaving date picks the Step again from them, up
// or down, in every closed year they now give another Allowance, and no
// Policy change reaches it. Everyone's Leave year runs from 1 January under
// the Default Policy, and all that's left carries for good, so each year's
// left is its Allowance and all those before it. 2026, 2027 and 2028 are
// closed, a year at a time, then the Policy is changed, and the dates are
// corrected in 2029.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Each starts on the date here, set before any year is closed. */
const starts = {
  "Luka Kovačević": "2025-07-01",
  "Lotte Peeters": "2020-01-01",
  "Tendai Moyo": "2025-07-01",
  "Mariana Quispe": "2022-07-01",
  "Íñigo Fernández": "2025-07-01",
  "Hannah Price": "2025-07-01",
  "Oliver Bennett": "2025-07-01",
  "Aminata Diop": "2025-07-01",
} as const;
const luka = worker("Luka Kovačević");
const lotte = worker("Lotte Peeters");
const tendai = worker("Tendai Moyo");
const mariana = worker("Mariana Quispe");
const inigo = worker("Íñigo Fernández");
const hannah = worker("Hannah Price");
const oliver = worker("Oliver Bennett");
const aminata = worker("Aminata Diop");

const policies = createPoliciesData(db, alice, memoryPublisher());
const today = "2029-01-11";

const everythingForGood: CarryOverRule = {
  tiers: [{ cap: unlimited, expiryMonths: null }],
  deficitCarries: false,
  protectedBy: [],
};
const settings = (
  allowance: number,
  { steps, unit }: { steps?: Steps; unit?: DayUnit } = {},
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance,
    carryOver: everythingForGood,
    ...(unit && { unit }),
    ...(steps && { steps }),
  },
});

/** The contractual scheme: 1 more a year, from 25 to 30. */
const contractual: Steps = {
  countFrom: "reachedIn",
  list: [
    { months: 12, allowance: 26 },
    { months: 24, allowance: 27 },
    { months: 36, allowance: 28 },
    { months: 48, allowance: 29 },
    { months: 60, allowance: 30 },
  ],
};
/** 200 hours, then 208 at 1 year, from the next Leave year. */
const hourlySteps: Steps = {
  countFrom: "next",
  list: [{ months: 12, allowance: 12_480 }],
};

let annual: { id: string };
let hourly: { id: string };
let stepless: { id: string };

const versions = new Map<string, number>();

/** Worker announces `changed` of `who`, whose dates are otherwise `starts`'. */
async function changes(
  who: (typeof seededWorkers)[number],
  changed: {
    startDate?: string;
    serviceDate?: string | null;
    leavingDate?: string | null;
  },
  on = today,
) {
  const version = (versions.get(who.id) ?? 1) + 1;
  versions.set(who.id, version);
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker changed",
      detail: {
        id: `01KH0000000000000000S${who.id.slice(-3)}${String(version).padStart(2, "0")}`,
        by: alice,
        worker: {
          id: who.id,
          name: who.name,
          role: who.role,
          location: who.location,
          status: who.status,
          email: who.email,
          country: who.country,
          region: null,
          startDate: starts[who.name as keyof typeof starts],
          leavingDate: null,
          accountId: who.accountId ?? null,
          payGroupId: null,
          archived: false,
          version,
          updatedAt: `${on}T10:00:00.000Z`,
          updatedBy: alice,
          ...changed,
        },
      },
    },
    on,
  );
}

/** The Worker's Carry-overs of `typeId`, oldest year first. */
const carriedOf = async (workerId: string, typeId = annual.id) =>
  (await readCarryOvers(db, [workerId])).filter(
    (carryOver) => carryOver.typeId === typeId,
  );

/** The Allowance and what was left of each closed year, oldest first. */
const figuresOf = async (workerId: string, typeId?: string) =>
  (await carriedOf(workerId, typeId)).map(({ allowance, leftOver }) => [
    allowance,
    leftOver,
  ]);

/** The Changes to the Carry-over with `id`, oldest first. */
const changesOf = async (id: string) =>
  (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();

async function added(name: string) {
  const type = await policies.addType({ name, family: "leave" });
  if (!type.ok) throw new Error(`${name} was refused`);
  return type.value;
}

beforeAll(async () => {
  [annual, hourly, stepless] = [
    await added("Annual leave"),
    await added("Hourly leave"),
    await added("Stepless leave"),
  ];
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    annual.id,
    settings(25, { steps: contractual }),
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    hourly.id,
    settings(12_000, { steps: hourlySteps, unit: "hours" }),
    setUpDay,
  );
  await policies.setPolicyType(id, stepless.id, settings(10), setUpDay);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  for (const who of [luka, lotte, tendai, mariana, inigo, oliver, aminata]) {
    await changes(who, {}, "2026-01-05");
  }
  await changes(hannah, { serviceDate: "2021-07-01" }, "2026-01-05");
  for (const madeOn of ["2027-01-05", "2028-01-05", "2029-01-05"]) {
    await makeCarryOvers(db, madeOn);
  }
  // Today's Policy differs from the one they closed by: nothing reads it.
  await policies.setPolicyType(
    id,
    annual.id,
    settings(5, {
      steps: { countFrom: "next", list: [{ months: 1, allowance: 6 }] },
    }),
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    stepless.id,
    settings(10, {
      steps: { countFrom: "reachedIn", list: [{ months: 1, allowance: 99 }] },
    }),
    setUpDay,
  );
});

describe("A Carry-over of a Type with Steps", () => {
  it("stores the Allowance they gave, the Type's own, its Steps and which Leave year they count from", async () => {
    const [first, , last] = await carriedOf(inigo.id);
    expect(first).toMatchObject({
      allowance: 26,
      leftOver: 26,
      steps: { ownAllowance: 25, ...contractual },
    });
    expect(last).toMatchObject({ allowance: 28, leftOver: 26 + 27 + 28 });
    const [made] = await changesOf(first!.id);
    expect(made!.after).toMatchObject({
      allowance: 26,
      ownAllowance: 25,
      steps: contractual,
    });
  });

  it("stores them in minutes for a Type in hours, by its own choice of year", async () => {
    const carried = await carriedOf(inigo.id, hourly.id);
    expect(carried.map(({ allowance }) => allowance)).toEqual([
      12_000, 12_480, 12_480,
    ]);
    expect(carried[0]).toMatchObject({
      unit: "hours",
      steps: { ownAllowance: 12_000, ...hourlySteps },
    });
  });

  it("has none where its Type had none, and a corrected date doesn't change its Allowance", async () => {
    const [before] = await carriedOf(luka.id, stepless.id);
    expect(before).not.toHaveProperty("steps");
    const [made] = await changesOf(before!.id);
    expect(made!.after).not.toHaveProperty("steps");
    expect(made!.after).not.toHaveProperty("ownAllowance");
  });

  it("picks the Step again for a Start date corrected back, in every closed year, though none lies between the two dates", async () => {
    expect(await figuresOf(luka.id)).toEqual([
      [26, 26],
      [27, 53],
      [28, 81],
    ]);

    await changes(luka, { startDate: "2022-07-01" });

    // 4 years' service reached in 2026, 5 in 2027.
    expect(await figuresOf(luka.id)).toEqual([
      [29, 29],
      [30, 59],
      [30, 89],
    ]);
    expect(await figuresOf(luka.id, hourly.id)).toEqual([
      [12_480, 12_480],
      [12_480, 24_960],
      [12_480, 37_440],
    ]);
    expect(await figuresOf(luka.id, stepless.id)).toEqual([
      [10, 10],
      [10, 20],
      [10, 30],
    ]);
    const [first] = await carriedOf(luka.id);
    const changed = await changesOf(first!.id);
    expect(changed).toHaveLength(2);
    expect(changed[1]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      reason: "Start date changed",
      before: { allowance: 26, leftOver: 26, days: 26 },
      after: { allowance: 29, leftOver: 29, days: 29 },
    });
  });

  it("gives its History the Allowance before and after, with the cause", async () => {
    await changes(inigo, { startDate: "2024-07-01" });
    const [first] = await carriedOf(inigo.id);
    const [history] = await createEntitlementsData(
      db,
      alice,
      memoryPublisher(),
    ).carryOverHistories([first!.id]);
    expect(history!.fixings).toEqual([
      expect.objectContaining({
        cause: "Start date changed",
        before: { leftOver: 26, days: 26 },
        allowance: { before: 26, after: 27 },
      }),
    ]);
  });

  it("picks it again down, for a Start date corrected forward", async () => {
    expect((await figuresOf(lotte.id)).map(([allowance]) => allowance)).toEqual(
      [30, 30, 30],
    );

    await changes(lotte, { startDate: "2025-07-01" });

    expect(await figuresOf(lotte.id)).toEqual([
      [26, 26],
      [27, 53],
      [28, 81],
    ]);
  });

  it("runs on down the chain to the years whose Allowance stays", async () => {
    expect(await figuresOf(mariana.id)).toEqual([
      [29, 29],
      [30, 59],
      [30, 89],
    ]);

    await changes(mariana, { startDate: "2021-07-01" });

    expect(await figuresOf(mariana.id)).toEqual([
      [30, 30],
      [30, 60],
      [30, 90],
    ]);
    const [, second] = await carriedOf(mariana.id);
    const last = (await changesOf(second!.id)).at(-1)!;
    expect(last.reason).toBe("Carry-over into the year changed");
    expect(last.after).not.toHaveProperty("allowance");
  });

  it("takes a Step away for a Leaving date before it's reached, and gives it back when that's cleared", async () => {
    await changes(tendai, { leavingDate: "2028-03-31" });

    // 91 of 366 days of 27, not 28: 6.71, rounded up, beside 53 carried in.
    expect(await figuresOf(tendai.id)).toEqual([
      [26, 26],
      [27, 53],
      [27, 60],
    ]);
    const [, , last] = await carriedOf(tendai.id);
    expect((await changesOf(last!.id)).at(-1)).toMatchObject({
      reason: "Leaving date changed",
      before: { allowance: 28 },
      after: { allowance: 27 },
    });

    await changes(tendai, {});
    expect(await figuresOf(tendai.id)).toEqual([
      [26, 26],
      [27, 53],
      [28, 81],
    ]);
  });

  it("closes by a Service date", async () => {
    // 5 years' service in 2026.
    expect(
      (await figuresOf(hannah.id)).map(([allowance]) => allowance),
    ).toEqual([30, 30, 30]);
  });

  it("picks the Step again for a Service date given, in every closed year it changes, telling nobody, and back down when it's cleared", async () => {
    const outboxed = () => db.selectFrom("outbox").select("id").execute();
    const waiting = await outboxed();
    const [stepless2026] = await carriedOf(oliver.id, stepless.id);

    await changes(oliver, { serviceDate: "2022-07-01" });

    // 4 years' service reached in 2026, 5 in 2027.
    expect(await figuresOf(oliver.id)).toEqual([
      [29, 29],
      [30, 59],
      [30, 89],
    ]);
    const [first] = await carriedOf(oliver.id);
    const [history] = await createEntitlementsData(
      db,
      alice,
      memoryPublisher(),
    ).carryOverHistories([first!.id]);
    expect(history!.fixings).toEqual([
      expect.objectContaining({
        cause: "Service date changed",
        allowance: { before: 26, after: 29 },
      }),
    ]);

    await changes(oliver, {});
    expect(await figuresOf(oliver.id)).toEqual([
      [26, 26],
      [27, 53],
      [28, 81],
    ]);
    expect((await changesOf(first!.id)).at(-1)).toMatchObject({
      by: SYSTEM,
      reason: "Service date changed",
      before: { allowance: 29 },
      after: { allowance: 26 },
    });
    // Its years change no Allowance, so they're left alone.
    expect(await changesOf(stepless2026!.id)).toHaveLength(1);
    expect(await outboxed()).toEqual(waiting);
  });

  it("names the Service date for the Step where the Start date changes with it, and the Start date for the days employed", async () => {
    await changes(aminata, {
      startDate: "2026-07-02",
      serviceDate: "2021-07-01",
    });

    // 183 of 2026's 365 days: of 30, 15.04, and of the stepless 10, 5.01.
    expect((await figuresOf(aminata.id))[0]).toEqual([30, 15.5]);
    const [first] = await carriedOf(aminata.id);
    expect((await changesOf(first!.id)).at(-1)!.reason).toBe(
      "Service date changed",
    );
    const [without] = await carriedOf(aminata.id, stepless.id);
    expect(without!.leftOver).toBe(5.5);
    expect((await changesOf(without!.id)).at(-1)!.reason).toBe(
      "Start date changed",
    );
  });

  it("lets nobody change its Steps, and the server a deploy behind fix it again without them", async () => {
    const [first] = await carriedOf(tendai.id);
    await expect(
      db
        .updateTable("carryOverSteps")
        .set({ months: 13 })
        .where("carryOverId", "=", first!.id)
        .where("months", "=", 12)
        .execute(),
    ).rejects.toThrow(/never changed/);
    // As that server writes, knowing nothing of them.
    await db
      .updateTable("carryOvers")
      .set({ leftOver: 26, version: sql<number>`version + 1` })
      .where("id", "=", first!.id)
      .execute();
    expect((await carriedOf(tendai.id))[0]).toMatchObject({
      steps: { ownAllowance: 25, ...contractual },
    });
  });
});
