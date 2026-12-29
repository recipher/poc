// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { balancesOf } from "../lib/balances.ts";
import type { CarryOverRule, TypeSettings } from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import type { NewTimeOff } from "./own-time-off.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { yearFrom } from "../test/leave-years.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Protected days (ADR 0085): Annual leave a Worker couldn't take because
// of Sickness or Maternity leave, kept beyond the Carry-over's cap, each
// part with its own use-by date, passing through year ends with it, and
// fixed again with its Carry-over. Everyone's Leave year runs from 1
// January under the Default Policy: 25 days of Annual leave, of which 5
// carry for 3 months, and Sickness keeps what it covered for 30 months,
// Maternity leave for 12. Carry-overs out of 2026 are made on 5 January
// 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const approver = createTimeOffData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
// In Tonga, which Time holds no Holidays for: Monday to Friday.
const sione = worker("Sione Taufa");
const luka = worker("Luka Kovačević");
const lotte = worker("Lotte Peeters");
const tendai = worker("Tendai Moyo");
const mariana = worker("Mariana Quispe");
const aminata = worker("Aminata Diop");

const madeOn = "2027-01-05";
const today = "2027-01-11";

let annual: { id: string };
let sickness: { id: string };
let maternity: { id: string };
let defaultPolicy: string;

const rule = (protectedBy: CarryOverRule["protectedBy"]): CarryOverRule => ({
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy,
});
const annualSettings = (protectedBy: CarryOverRule["protectedBy"]) =>
  ({
    approval: true,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance: 25, carryOver: rule(protectedBy) },
  }) satisfies TypeSettings;

/** Records Time off for `who` of `typeId`, failing the case if refused. */
async function records(
  who: { id: string },
  typeId: string,
  firstDay: string,
  lastDay: string,
  more: Partial<NewTimeOff> = {},
  on = today,
) {
  const added = await approver.addTimeOff(
    {
      workerId: who.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
      ...more,
    },
    on,
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

/** The Worker's Carry-over of Annual leave out of the year to `yearLastDay`. */
async function carryOverOf(workerId: string, yearLastDay = "2026-12-31") {
  return (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === annual.id && carryOver.yearLastDay === yearLastDay,
  )!;
}

/** Each part of a Carry-over's Protected days, as the test reads it. */
const partsOf = (
  carryOver: Awaited<ReturnType<typeof carryOverOf>>,
): unknown[] =>
  (carryOver.parts ?? []).map(
    ({ protectorName, passing, useBy, covered, days }) => ({
      protectorName,
      passing,
      useBy,
      ...(covered === undefined ? {} : { covered }),
      days,
    }),
  );

beforeAll(async () => {
  defaultPolicy = (await policies.defaultPolicy()).id;
  const add = async (name: string, family: "leave" | "absence") => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    return added.value;
  };
  annual = await add("Annual leave", "leave");
  sickness = await add("Sickness", "absence");
  maternity = await add("Maternity leave", "leave");
  await policies.setPolicyType(
    defaultPolicy,
    sickness.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: { per: "none" },
    },
    setUpDay,
  );
  await policies.setPolicyType(
    defaultPolicy,
    maternity.id,
    {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "arrival",
        unit: "weeks",
        allowance: 52,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      },
    },
    setUpDay,
  );
  await policies.setPolicyType(
    defaultPolicy,
    annual.id,
    annualSettings([
      { typeId: sickness.id, expiryMonths: 30 },
      { typeId: maternity.id, expiryMonths: 12 },
    ]),
    setUpDay,
  );
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );

  // Sione: 10 days of Sickness, 5 of Annual leave.
  await records(sione, sickness.id, "2026-03-02", "2026-03-13");
  await records(sione, annual.id, "2026-06-01", "2026-06-05");
  // Luka: 4 weeks of Maternity leave, 20 Working days, and 2 days of
  // Sickness, two of them Half days.
  await records(luka, maternity.id, "2026-11-02", "2026-11-29", {
    newArrival: { kind: "birth", children: 1, expectedDate: "2026-11-16" },
  });
  await records(luka, sickness.id, "2026-09-07", "2026-09-07", {
    endsMorning: true,
  });
  await records(luka, sickness.id, "2026-09-09", "2026-09-10", {
    startsAfternoon: true,
  });
  // Lotte: 10 days of Sickness, and 20 of Annual leave, leaving 5.
  await records(lotte, sickness.id, "2026-03-02", "2026-03-13");
  await records(lotte, annual.id, "2026-06-01", "2026-06-26");
  // Tendai: 10 days of Sickness, and 27 of Annual leave, 2 over.
  await records(tendai, sickness.id, "2026-03-02", "2026-03-13");
  await records(tendai, annual.id, "2026-06-01", "2026-07-07");

  await makeCarryOvers(db, madeOn);
});

describe("Making a Carry-over with Protected days", () => {
  it("keeps the Working days Sickness covered beyond the cap, with its own use-by date, then carries by the ordinary rule", async () => {
    const carryOver = await carryOverOf(sione.id);

    expect(carryOver).toMatchObject({ leftOver: 20, days: 5 });
    expect(carryOver.rule.protectedBy).toEqual(
      [
        { typeId: sickness.id, expiryMonths: 30 },
        { typeId: maternity.id, expiryMonths: 12 },
      ].sort((a, b) => (a.typeId < b.typeId ? -1 : 1)),
    );
    expect(partsOf(carryOver)).toEqual([
      {
        protectorName: "Sickness",
        passing: false,
        useBy: "2029-06-30",
        covered: 10,
        days: 10,
      },
      {
        protectorName: "Maternity leave",
        passing: false,
        useBy: "2027-12-31",
        covered: 0,
        days: 0,
      },
    ]);
  });

  it("counts the Working days inside leave in weeks, stored with it, and Half days as halves", async () => {
    const carryOver = await carryOverOf(luka.id);

    expect(partsOf(carryOver)).toEqual([
      {
        protectorName: "Sickness",
        passing: false,
        useBy: "2029-06-30",
        covered: 2,
        days: 2,
      },
      {
        protectorName: "Maternity leave",
        passing: false,
        useBy: "2027-12-31",
        covered: 20,
        days: 20,
      },
    ]);
    expect(carryOver.parts![1]!.coveredInWeeks).toBe(20);
    // 25 left: 22 protected, 3 carried by the ordinary rule.
    expect(carryOver).toMatchObject({ leftOver: 25, days: 3 });
  });

  it("protects no more than is left", async () => {
    const carryOver = await carryOverOf(lotte.id);

    expect(carryOver).toMatchObject({ leftOver: 5, days: 0 });
    expect(partsOf(carryOver)[0]).toMatchObject({ covered: 10, days: 5 });
  });

  it("protects nothing from a deficit", async () => {
    const carryOver = await carryOverOf(tendai.id);

    expect(carryOver).toMatchObject({ leftOver: -2, days: 0 });
    expect(partsOf(carryOver)[0]).toMatchObject({ covered: 10, days: 0 });
  });

  it("lists its parts in its History", async () => {
    const carryOver = await carryOverOf(sione.id);
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: carryOver.id,
    });

    expect(changes[0]!.after).toMatchObject({
      days: 5,
      protectedDays: [
        {
          protectorTypeId: sickness.id,
          passing: false,
          useBy: "2029-06-30",
          covered: 10,
          days: 10,
        },
        {
          protectorTypeId: maternity.id,
          passing: false,
          useBy: "2027-12-31",
          covered: 0,
          days: 0,
        },
      ],
    });
  });

  it("adds the parts to the next year's Balance", async () => {
    const carryOver = await carryOverOf(sione.id);
    const [balance] = balancesOf({
      leaveYear: yearFrom({ day: 1, month: 1 }, 2027),
      types: [
        {
          type: { id: annual.id, name: "Annual leave", family: "leave" },
          settings: annualSettings([]),
        },
      ],
      startDate: sione.startDate,
      days: [],
      today: "2027-02-01",
      carryOvers: [carryOver],
    });

    expect(balance!.left).toBe(25 + 5 + 10);
  });
});

describe("Fixing a Carry-over with Protected days again", () => {
  it("fixes its parts again when the protecting Time off changes, down the chain", async () => {
    const sickness2026 = await records(
      aminata,
      sickness.id,
      "2026-03-02",
      "2026-03-13",
    );
    expect(partsOf(await carryOverOf(aminata.id))[0]).toMatchObject({
      covered: 10,
      days: 10,
    });

    const corrected = await approver.correctTimeOff(
      {
        id: sickness2026.id,
        workerId: aminata.id,
        firstDay: "2026-03-02",
        lastDay: "2026-03-06",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(corrected.ok).toBe(true);

    const carryOver = await carryOverOf(aminata.id);
    expect(partsOf(carryOver)[0]).toMatchObject({ covered: 5, days: 5 });
    expect(carryOver).toMatchObject({ leftOver: 25, days: 5 });
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: carryOver.id,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      reason: "Time off in the year changed",
      before: {
        protectedDays: [
          expect.objectContaining({ days: 10 }),
          expect.objectContaining({ days: 0 }),
        ],
      },
      after: {
        protectedDays: [
          expect.objectContaining({ days: 5 }),
          expect.objectContaining({ days: 0 }),
        ],
      },
    });
  });

  it("never gains Protected days when made before them", async () => {
    // As one made before this shipped: no protecting Types stored.
    const before = await carryOverOf(mariana.id);
    await owner
      .deleteFrom("carryOverProtectedDays")
      .where("carryOverId", "=", before.id)
      .execute();
    expect((await carryOverOf(mariana.id)).parts ?? []).toEqual([]);

    await records(mariana, sickness.id, "2026-03-02", "2026-03-13");

    expect(await carryOverOf(mariana.id)).toMatchObject({
      leftOver: 25,
      days: 5,
    });
    expect((await carryOverOf(mariana.id)).parts ?? []).toEqual([]);
  });
});

describe("Protected days passing through year ends", () => {
  it("pass into each next Carry-over with the same use-by date, reason and reminded mark, never protected again, and are fixed again down the chain", async () => {
    const out2026 = await carryOverOf(sione.id);
    const sicknessPart = (
      await owner
        .updateTable("carryOverProtectedDays")
        .set({ remindedAt: new Date("2027-01-02T00:00:00Z") })
        .where("carryOverId", "=", out2026.id)
        .where("protectorTypeId", "=", sickness.id)
        .returning("id")
        .execute()
    )[0];
    expect(sicknessPart).toBeDefined();
    await makeCarryOvers(db, "2028-01-05");
    await makeCarryOvers(db, "2029-01-05");

    const passed = {
      protectorName: "Sickness",
      passing: true,
      useBy: "2029-06-30",
      days: 10,
    };
    const out2027 = await carryOverOf(sione.id, "2027-12-31");
    // 25 of its own, 5 carried that lapsed, and 10 Protected: 35 left.
    expect(out2027).toMatchObject({ leftOver: 35, days: 5 });
    expect(partsOf(out2027)).toEqual([
      passed,
      expect.objectContaining({
        protectorName: "Sickness",
        passing: false,
        covered: 0,
        days: 0,
      }),
      expect.objectContaining({
        protectorName: "Maternity leave",
        passing: false,
        days: 0,
      }),
    ]);
    expect(out2027.parts![0]!.remindedAt).toBe("2027-01-02T00:00:00.000Z");
    const out2028 = await carryOverOf(sione.id, "2028-12-31");
    expect(partsOf(out2028)[0]).toEqual(passed);
    expect(out2028.parts![0]!.remindedAt).toBe("2027-01-02T00:00:00.000Z");

    // Sickness in 2026 corrected to one day: one Protected day, down the chain.
    const [sickness2026] = await db
      .selectFrom("timeOff")
      .select("id")
      .where("workerId", "=", sione.id)
      .where("typeId", "=", sickness.id)
      .execute();
    const corrected = await approver.correctTimeOff(
      {
        id: sickness2026!.id,
        workerId: sione.id,
        firstDay: "2026-03-02",
        lastDay: "2026-03-02",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2029-01-11",
    );
    expect(corrected.ok).toBe(true);

    expect(partsOf(await carryOverOf(sione.id))[0]).toMatchObject({
      covered: 1,
      days: 1,
    });
    expect(partsOf(await carryOverOf(sione.id, "2027-12-31"))[0]).toMatchObject(
      { passing: true, days: 1 },
    );
    const fixed2028 = await carryOverOf(sione.id, "2028-12-31");
    expect(partsOf(fixed2028)[0]).toMatchObject({ passing: true, days: 1 });
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: fixed2028.id,
    });
    expect(changes[0]).toMatchObject({
      reason: "Carry-over into the year changed",
    });
  });
});

describe("The server a deploy behind", () => {
  it("can still fix a Carry-over with Protected days again by its carry sum of all that was left", async () => {
    const carryOver = await carryOverOf(luka.id);

    // 25 left, as it reads it: the lesser of it and the cap of 5.
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable("carryOvers")
        .set({ leftOver: "25" })
        .where("id", "=", carryOver.id)
        .execute();
      // And its Tier part.
      await trx
        .updateTable("carryOverTierParts")
        .set({ days: "5" })
        .where("carryOverId", "=", carryOver.id)
        .where("tier", "=", 1)
        .execute();
    });

    expect(await carryOverOf(luka.id)).toMatchObject({ days: 5 });
  });

  it("can still fix a Carry-over again after a late change leaves less than its Protected days", async () => {
    const carryOver = await carryOverOf(lotte.id);

    // 5 left, all protected; then 2 more days of Annual leave in the
    // closed year. It knows nothing of Protected days: 3 left, carried
    // by the ordinary rule.
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable("carryOvers")
        .set({ leftOver: "3" })
        .where("id", "=", carryOver.id)
        .execute();
      // And its Tier part.
      await trx
        .updateTable("carryOverTierParts")
        .set({ days: "3" })
        .where("carryOverId", "=", carryOver.id)
        .where("tier", "=", 1)
        .execute();
    });

    expect(await carryOverOf(lotte.id)).toMatchObject({
      leftOver: 3,
      days: 3,
    });
  });
});
