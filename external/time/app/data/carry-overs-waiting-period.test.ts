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
  type TypeSettings,
  type WaitingPeriodSetting,
} from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Carry-over keeps the Waiting period it was fixed by (ADR 0098), beside
// its Allowance and rule, so fixing it again never reads today's Policy.
// A Leave year ending inside a Waiting period credited once it's over
// carries what was earned from the Start date, under the Tiers' caps; a
// Leaving date that cuts that Waiting period short fixes it again with
// none of them carried. Everyone's Leave year runs from 1 January under
// the Default Policy: 10 days of Annual leave, credited at the end of a
// 6-month Waiting period, and 10 of Personal days, nothing earned until
// the end of a 2-month one, each with up to 5 carrying for 3 months.
// The Workers here start on 1 October 2026: 92 of 2026's 365 days.
// Carry-overs out of 2026 are made on 5 January 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Starts on 1 October 2026. */
const credited = worker("Luka Kovačević");
/** Starts on 1 October 2026, and books a day in December. */
const booking = worker("Lotte Peeters");
/** Starts on 1 October 2026, and is given a Leaving date in February. */
const leaving = worker("Tendai Moyo");
/** Employed all 2026, long past either Waiting period. */
const longServing = worker("Mariana Quispe");

const policies = createPoliciesData(db, alice, memoryPublisher());

const madeOn = "2027-01-05";
const today = "2027-01-11";

const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};
const settings = (waitingPeriod: WaitingPeriodSetting): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 10,
    carryOver: fiveForThreeMonths,
    waitingPeriod,
  },
});
const sixMonthsCredited: WaitingPeriodSetting = {
  length: 6,
  unit: "months",
  variant: "creditedAtEnd",
};
const twoMonthsNothing: WaitingPeriodSetting = {
  length: 2,
  unit: "months",
  variant: "nothingUntilEnd",
};

let annual: { id: string };
let personal: { id: string };

/** A `Worker changed` Event for `who`, as Worker publishes it, at `version`. */
const workerChanged = (
  who: (typeof seededWorkers)[number],
  version: number,
  changed: { startDate?: string; leavingDate?: string | null },
) => ({
  source: "poc.worker" as const,
  detailType: "Worker changed" as const,
  detail: {
    id: `01KH0000000000000000002${who.id.slice(-1)}${String(version).padStart(2, "0")}`,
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
      startDate: "2026-10-01",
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

/** The Worker's Carry-over of `typeId` out of 2026. */
const carryOverOf = async (workerId: string, typeId: string) =>
  (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === "2026-12-31",
  )!;

/** The Changes to the Carry-over with `id`, oldest first. */
async function changesOf(id: string) {
  return (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();
}

beforeAll(async () => {
  const addedAnnual = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  const addedPersonal = await policies.addType({
    name: "Personal days",
    family: "leave",
  });
  if (!addedAnnual.ok || !addedPersonal.ok) throw new Error("Refused");
  annual = addedAnnual.value;
  personal = addedPersonal.value;
  const { id: defaultPolicy } = await policies.defaultPolicy();
  for (const [typeId, waitingPeriod] of [
    [annual.id, sixMonthsCredited],
    [personal.id, twoMonthsNothing],
  ] as const) {
    const set = await policies.setPolicyType(
      defaultPolicy,
      typeId,
      settings(waitingPeriod),
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }
  for (const who of [credited, booking, leaving]) {
    await receive(db, workerChanged(who, 2, {}), "2026-09-15");
  }
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await makeCarryOvers(db, madeOn);
  // Today's Policy swaps the two Waiting periods: no fixing again reads it.
  for (const [typeId, waitingPeriod] of [
    [annual.id, twoMonthsNothing],
    [personal.id, sixMonthsCredited],
  ] as const) {
    const set = await policies.setPolicyType(
      defaultPolicy,
      typeId,
      settings(waitingPeriod),
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }
});

describe("a Carry-over keeps the Waiting period it was fixed by", () => {
  it("stores the Waiting period of the Policy it's made by, beside its Allowance and rule", async () => {
    expect(await carryOverOf(credited.id, annual.id)).toMatchObject({
      allowance: 10,
      rule: fiveForThreeMonths,
      waitingPeriod: sixMonthsCredited,
    });
    expect(await carryOverOf(credited.id, personal.id)).toMatchObject({
      waitingPeriod: twoMonthsNothing,
    });
  });

  it("carries what a Leave year ending inside a Waiting period credited once it's over earned, under the Tiers' caps", async () => {
    // 10 × 92/365 = 2.52, rounded up to 3 left; the cap of 5 × 92/365 =
    // 1.26, rounded up to 1.5.
    expect(await carryOverOf(credited.id, annual.id)).toMatchObject({
      leftOver: 3,
      days: 1.5,
    });
    // Nothing earned until 1 December: 10 × 31/365 = 0.85, rounded up to
    // 1 left; the cap 5 × 31/365 = 0.42, rounded up to 0.5.
    expect(await carryOverOf(credited.id, personal.id)).toMatchObject({
      leftOver: 1,
      days: 0.5,
    });
  });

  it("fixes again by the stored Waiting period after a Policy edit, never today's", async () => {
    const before = await carryOverOf(booking.id, personal.id);
    expect(before).toMatchObject({ leftOver: 1, days: 0.5 });

    // A day of Personal days on Monday 14 December.
    const added = await createTimeOffData(
      db,
      booking,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: booking.id,
        typeId: personal.id,
        firstDay: "2026-12-14",
        lastDay: "2026-12-14",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);

    // Still from 1 December, as stored: 1 less the day leaves none.
    expect(await carryOverOf(booking.id, personal.id)).toEqual({
      ...before,
      leftOver: 0,
      days: 0,
    });
  });

  it("fixes again, carrying none, when a Leaving date cuts the Waiting period credited once it's over short", async () => {
    const before = await carryOverOf(leaving.id, annual.id);
    expect(before).toMatchObject({ leftOver: 3, days: 1.5 });

    // The Waiting period would have ended on 1 April 2027.
    await receive(
      db,
      workerChanged(leaving, 3, { leavingDate: "2027-02-15" }),
      today,
    );

    expect(await carryOverOf(leaving.id, annual.id)).toEqual({
      ...before,
      leftOver: 0,
      days: 0,
    });
    expect((await changesOf(before.id)).at(-1)).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: SYSTEM,
        reason: "Leaving date changed",
        before: expect.objectContaining({ leftOver: 3, days: 1.5 }),
        after: expect.objectContaining({ leftOver: 0, days: 0 }),
      }),
    );
  });

  it("reads one made before Carry-overs stored a Waiting period as having none", async () => {
    const { id } = await carryOverOf(longServing.id, annual.id);
    // As the migration leaves one made before it.
    await owner
      .updateTable("carryOvers")
      .set({
        waitingPeriodLength: null,
        waitingPeriodUnit: null,
        waitingPeriodVariant: null,
      })
      .where("id", "=", id)
      .execute();

    const carryOver = await carryOverOf(longServing.id, annual.id);
    expect(carryOver).toMatchObject({ leftOver: 10, days: 5 });
    expect(carryOver).not.toHaveProperty("waitingPeriod");
  });
});
