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
  doesNotCount,
  noCarryOver,
  type CarryOverRule,
  type TypeSettings,
} from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { leaveYearsNamed } from "../lib/leave-year.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Carry-over fixed again (ADR 0073): when Standing Time off in its closed
// Leave year is added, changed, cancelled or declined, in the same write,
// by its stored Allowance and rule, on down the chain of closed years
// until nothing changes, each fixing again that changes a figure with its
// Change by System and its cause. Carry-overs out of 2026 are made on 5
// January 2027, everyone's Leave year from 1 January under the Default
// Policy: 25 days of Annual leave, of which 5 carry for 3 months.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const luka = worker("Luka Kovačević");
const lotte = worker("Lotte Peeters");
const tendai = worker("Tendai Moyo");
const mariana = worker("Mariana Quispe");
const aminata = worker("Aminata Diop");
const inigo = worker("Íñigo Fernández");
const valentina = worker("Valentina Rodríguez");
const andres = worker("Andrés Paredes");
const camille = worker("Camille Lefèvre");
// In Tonga, which Time holds no Holidays for: Monday to Friday.
const sione = worker("Sione Taufa");

const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOffFor = (who: { id: string; name: string; email: string }) =>
  createTimeOffData(db, who, memoryPublisher());
const approver = createTimeOffData(db, alice, memoryPublisher());

/** The day the Carry-overs out of 2026 are made. */
const madeOn = "2027-01-05";
/** A day after, when the closed year's Time off changes. */
const today = "2027-01-11";

const settings = (
  allowance: number,
  carryOver: CarryOverRule = noCarryOver,
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance, carryOver },
});
const notCounting: TypeSettings = {
  approval: true,
  backdating: "unlimited",
  counting: doesNotCount,
};
const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};

let annual: { id: string };
let sickness: { id: string };
let defaultPolicy: string;

/** Asks for Leave of Annual leave from `firstDay` to `lastDay`, on `today`. */
async function asks(
  who: { id: string; name: string; email: string },
  firstDay: string,
  lastDay: string,
  days: number,
  on = today,
) {
  const added = await timeOffFor(who).addTimeOff(
    {
      workerId: who.id,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    on,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  if (added.value.days !== days) {
    throw new Error(`Counted ${added.value.days} days, not ${days}`);
  }
  return added.value;
}

/** The Worker's Carry-over of Annual leave out of the Leave year to `yearLastDay`. */
async function carryOverOf(workerId: string, yearLastDay = "2026-12-31") {
  const carried = await readCarryOvers(db, [workerId]);
  return carried.find(
    (carryOver) =>
      carryOver.typeId === annual.id && carryOver.yearLastDay === yearLastDay,
  )!;
}

/** Every Carry-over and every Change to one. */
async function everything() {
  const { rows } = await sql<{ count: string }>`
    select count(*) from history where record_kind = 'carry-over'
  `.execute(db);
  return {
    carryOvers: await readCarryOvers(
      db,
      seededWorkers.map(({ id }) => id),
    ),
    changes: Number(rows[0]!.count),
  };
}

/** A `Worker changed` Event for `who`, as Worker publishes it, at `version`. */
const workerChanged = (
  who: (typeof seededWorkers)[number],
  version: number,
  changed: { country?: string; archived?: boolean },
) => ({
  source: "poc.worker" as const,
  detailType: "Worker changed" as const,
  detail: {
    id: `01KH0000000000000000000E${String(version).padStart(2, "0")}`,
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
      startDate: who.startDate,
      leavingDate: who.leavingDate ?? null,
      accountId: who.accountId ?? null,
      payGroupId: null,
      archived: false,
      version,
      updatedAt: "2027-01-11T10:00:00.000Z",
      updatedBy: alice,
      ...changed,
    },
  },
});

/** The Changes to the Carry-over with `id`, oldest first. */
async function changesOf(id: string) {
  return (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();
}

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  const absence = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!absence.ok) throw new Error("Sickness was refused");
  sickness = absence.value;
  defaultPolicy = (await policies.defaultPolicy()).id;
  await policies.setPolicyType(
    defaultPolicy,
    annual.id,
    settings(25, fiveForThreeMonths),
    setUpDay,
  );
  // Sickness counts: 10 days, of which 2 carry for good.
  await policies.setPolicyType(
    defaultPolicy,
    sickness.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        allowance: 10,
        carryOver: {
          tiers: [{ cap: 2, expiryMonths: null }],
          deficitCarries: false,
          protectedBy: [],
        },
      },
    },
    setUpDay,
  );
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await makeCarryOvers(db, madeOn);
  // Today's Policy differs from the one they were fixed by: no fixing
  // again reads it.
  await policies.setPolicyType(
    defaultPolicy,
    annual.id,
    settings(30, {
      tiers: [{ cap: 10, expiryMonths: 6 }],
      deficitCarries: false,
      protectedBy: [],
    }),
    setUpDay,
  );
});

describe("Fixing a Carry-over again", () => {
  it("fixes it again when Time off is added in its closed year, by its stored Allowance and rule, with a Change by System", async () => {
    const before = await carryOverOf(luka.id);
    // 22 working days in June 2026 leave 3 of the stored 25, all carried.
    await asks(luka, "2026-06-01", "2026-06-30", 22);

    expect(await carryOverOf(luka.id)).toEqual({
      ...before,
      leftOver: 3,
      days: 3,
    });
    const changes = await changesOf(before.id);
    expect(changes).toHaveLength(2);
    expect(changes[1]).toEqual(
      expect.objectContaining({
        kind: "edited",
        version: 2,
        by: SYSTEM,
        reason: "Time off in the year changed",
        before: { leftOver: 25, days: 5 },
        after: { leftOver: 3, days: 3 },
      }),
    );
  });

  it("fixes it again when the closed year's Time off is changed", async () => {
    const leave = await asks(lotte, "2026-06-01", "2026-06-30", 22);
    const corrected = await approver.correctTimeOff(
      {
        id: leave.id,
        workerId: lotte.id,
        firstDay: "2026-06-01",
        lastDay: "2026-06-05",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(corrected.ok).toBe(true);

    const carryOver = await carryOverOf(lotte.id);
    expect(carryOver).toMatchObject({ leftOver: 20, days: 5 });
    expect((await changesOf(carryOver.id))[2]).toEqual(
      expect.objectContaining({
        by: SYSTEM,
        reason: "Time off in the year changed",
        before: { leftOver: 3, days: 3 },
        after: { leftOver: 20, days: 5 },
      }),
    );
  });

  it("fixes it again when the closed year's Time off is cancelled", async () => {
    const leave = await asks(tendai, "2026-06-01", "2026-06-30", 22);
    const cancelled = await timeOffFor(tendai).cancelOwnTimeOff(
      { id: leave.id, workerId: tendai.id },
      today,
    );
    expect(cancelled.ok).toBe(true);

    const carryOver = await carryOverOf(tendai.id);
    expect(carryOver).toMatchObject({ leftOver: 25, days: 5 });
    expect((await changesOf(carryOver.id))[2]).toEqual(
      expect.objectContaining({
        reason: "Time off in the year changed",
        before: { leftOver: 3, days: 3 },
        after: { leftOver: 25, days: 5 },
      }),
    );
  });

  it("fixes it again when the closed year's Time off is declined, a Change for what was left alone when the days carried stay", async () => {
    const leave = await asks(mariana, "2026-09-07", "2026-09-11", 5);
    const declined = await approver.decideTimeOff(
      { id: leave.id, workerId: mariana.id, decision: "declined" },
      today,
    );
    expect(declined.ok).toBe(true);

    const carryOver = await carryOverOf(mariana.id);
    expect(carryOver).toMatchObject({ leftOver: 25, days: 5 });
    expect((await changesOf(carryOver.id)).slice(1)).toEqual([
      expect.objectContaining({
        reason: "Time off in the year changed",
        before: { leftOver: 25 },
        after: { leftOver: 20 },
      }),
      expect.objectContaining({
        reason: "Time off in the year changed",
        before: { leftOver: 20 },
        after: { leftOver: 25 },
      }),
    ]);
  });

  it("adds no Change when fixing it again changes nothing, as approving does", async () => {
    const leave = await asks(aminata, "2026-09-07", "2026-09-11", 5);
    const approved = await approver.decideTimeOff(
      { id: leave.id, workerId: aminata.id, decision: "approved" },
      today,
    );
    expect(approved.ok).toBe(true);

    const carryOver = await carryOverOf(aminata.id);
    expect(carryOver).toMatchObject({ leftOver: 20, days: 5 });
    expect(await changesOf(carryOver.id)).toHaveLength(2);
  });

  it("fixes it again when Requested Time off in its closed year is cancelled as the Worker is Archived", async () => {
    await asks(andres, "2026-06-01", "2026-06-30", 22);
    await receive(db, workerChanged(andres, 2, { archived: true }), today);

    const carryOver = await carryOverOf(andres.id);
    expect(carryOver).toMatchObject({ leftOver: 25, days: 5 });
    expect((await changesOf(carryOver.id))[2]).toEqual(
      expect.objectContaining({
        by: SYSTEM,
        reason: "Time off in the year changed",
        before: { leftOver: 3, days: 3 },
        after: { leftOver: 25, days: 5 },
      }),
    );
  });

  it("runs on down the chain, fixing a year that has itself closed by its own stored rule when the days carried into it change", async () => {
    // 2027's Carry-overs, made by today's Policy: 30 days, of which 10
    // carry. Íñigo's 2027 had 30 and the 5 carried out of 2026, all used
    // first by his 5 days in February, so none lapsed: 30 left.
    await asks(inigo, "2027-02-01", "2027-02-05", 5);
    // Camille used 2 of hers, and the other 3 lapsed: 30 left too.
    await asks(camille, "2027-02-01", "2027-02-02", 2);
    await makeCarryOvers(db, "2028-01-05");
    const into2027 = await carryOverOf(inigo.id, "2027-12-31");
    expect(into2027).toMatchObject({ allowance: 30, leftOver: 30, days: 10 });
    const camilleInto2027 = await carryOverOf(camille.id, "2027-12-31");
    expect(camilleInto2027).toMatchObject({ leftOver: 30, days: 10 });
    await policies.setPolicyType(
      defaultPolicy,
      annual.id,
      settings(20),
      setUpDay,
    );

    await asks(inigo, "2026-06-01", "2026-06-30", 22, "2028-01-10");
    await asks(camille, "2026-06-01", "2026-06-30", 22, "2028-01-10");

    const out2026 = await carryOverOf(inigo.id);
    expect(out2026).toMatchObject({ leftOver: 3, days: 3 });
    // 3 carried into 2027 now, all used: 2 fewer left.
    expect(await carryOverOf(inigo.id, "2027-12-31")).toEqual({
      ...into2027,
      leftOver: 28,
      days: 10,
    });
    expect((await changesOf(into2027.id)).slice(1)).toEqual([
      expect.objectContaining({
        kind: "edited",
        by: SYSTEM,
        reason: "Carry-over into the year changed",
        before: { leftOver: 30 },
        after: { leftOver: 28 },
      }),
    ]);
    // 3 carried into Camille's 2027 now, 2 used and 1 lapsed: what lapsed
    // takes up the difference, so hers comes out the same.
    expect(await carryOverOf(camille.id)).toMatchObject({
      leftOver: 3,
      days: 3,
    });
    expect(await carryOverOf(camille.id, "2027-12-31")).toEqual(
      camilleInto2027,
    );
    expect(await changesOf(camilleInto2027.id)).toHaveLength(1);
    await policies.setPolicyType(
      defaultPolicy,
      annual.id,
      settings(30, {
        tiers: [{ cap: 10, expiryMonths: 6 }],
        deficitCarries: false,
        protectedBy: [],
      }),
      setUpDay,
    );
  });
});

describe("Fixing a Carry-over again for Open Absence", () => {
  it("fixes it again when Open Absence reaching into its closed year is reported, corrected and ended", async () => {
    const sicknessOf = async () =>
      (await readCarryOvers(db, [sione.id])).find(
        ({ typeId, yearLastDay }) =>
          typeId === sickness.id && yearLastDay === "2026-12-31",
      )!;
    const { id } = await sicknessOf();
    const data = timeOffFor(sione);

    // From Monday 28 December: 4 days of 2026.
    const reported = await data.addOpenAbsence(
      {
        workerId: sione.id,
        typeId: sickness.id,
        firstDay: "2026-12-28",
        startsAfternoon: false,
      },
      today,
    );
    if (!reported.ok) throw new Error("Refused");
    expect(await sicknessOf()).toMatchObject({ leftOver: 6, days: 2 });

    // From Wednesday 30th: 2 days.
    await approver.correctOpenAbsence(
      {
        id: reported.value.id,
        workerId: sione.id,
        firstDay: "2026-12-30",
        startsAfternoon: false,
      },
      today,
    );
    expect(await sicknessOf()).toMatchObject({ leftOver: 8, days: 2 });

    // To Wednesday 30th: 1 day.
    await data.endOpenAbsence(
      {
        id: reported.value.id,
        workerId: sione.id,
        lastDay: "2026-12-30",
        endsMorning: false,
      },
      today,
    );
    expect(await sicknessOf()).toMatchObject({ leftOver: 9, days: 2 });
    expect(
      (await changesOf(id)).slice(1).map(({ reason, after }) => ({
        reason,
        after,
      })),
    ).toEqual([
      { reason: "Time off in the year changed", after: { leftOver: 6 } },
      { reason: "Time off in the year changed", after: { leftOver: 8 } },
      { reason: "Time off in the year changed", after: { leftOver: 9 } },
    ]);
  });
});

describe("What doesn't fix a Carry-over again", () => {
  it("leaves every one as it is when a Worker moves Country", async () => {
    const before = await everything();
    await receive(db, workerChanged(valentina, 2, { country: "AR" }), today);

    expect(await everything()).toEqual(before);
  });

  it("leaves every one as it is when the Leave year start moves", async () => {
    const before = await everything();
    await policies.setLeaveYear(defaultPolicy, { day: 1, month: 4 });

    expect(await everything()).toEqual(before);
    await policies.setLeaveYear(defaultPolicy, { day: 1, month: 1 });
  });

  it("leaves every one as it is when its Type stops counting, which then adds to nothing, and counts again when the Type does", async () => {
    const before = await everything();
    const reads = timeOffFor(luka);
    const into2027 = async () => {
      const figures = await reads.leaveYearFigures([luka.id], {
        today,
        years: ({ leaveYears }) => leaveYearsNamed(leaveYears, 2027),
      });
      const { balances } = figures.get(luka.id)!.years[0]!;
      return balances.find(({ type }) => type.id === annual.id)?.entitlement;
    };
    await policies.setPolicyType(
      defaultPolicy,
      annual.id,
      notCounting,
      setUpDay,
    );

    expect(await everything()).toEqual(before);
    expect(await into2027()).toBeUndefined();

    await policies.setPolicyType(
      defaultPolicy,
      annual.id,
      settings(30, {
        tiers: [{ cap: 10, expiryMonths: 6 }],
        deficitCarries: false,
        protectedBy: [],
      }),
      setUpDay,
    );
    // 30 by today's Policy, and the 3 Luka carried out of 2026.
    expect(await into2027()).toMatchObject({ allowance: 30, days: 33 });
  });
});
