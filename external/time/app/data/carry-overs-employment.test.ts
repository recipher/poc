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
  noCarryOver,
  type CarryOverRule,
  type TypeSettings,
} from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Carry-over fixed again when Worker announces a changed Start date or
// Leaving date (ADR 0073): in the subscriber's transaction, its stored
// Allowance pro-rated afresh by its stored rule, and its cap by the
// share of the year employed (ADR 0088), a Worker no longer
// employed on the anchor day carrying nothing, on down the chain of closed
// years. Carry-overs out of 2026 are made on 5 January 2027, everyone's
// Leave year from 1 January under the Default Policy: 25 days of Annual
// leave, of which 5 carry for 3 months.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const luka = worker("Luka Kovačević");
const lotte = worker("Lotte Peeters");
const tendai = worker("Tendai Moyo");
const mariana = worker("Mariana Quispe");
const inigo = worker("Íñigo Fernández");

const policies = createPoliciesData(db, alice, memoryPublisher());

/** The day the Carry-overs out of 2026 are made. */
const madeOn = "2027-01-05";
/** A day after, when Worker announces the change. */
const today = "2027-01-11";

const settings = (
  allowance: number,
  carryOver: CarryOverRule = noCarryOver,
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance, carryOver },
});
const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};

let annual: { id: string };

/** The Worker's Carry-over of Annual leave out of the Leave year to `yearLastDay`. */
async function carryOverOf(workerId: string, yearLastDay = "2026-12-31") {
  const carried = await readCarryOvers(db, [workerId]);
  return carried.find(
    (carryOver) =>
      carryOver.typeId === annual.id && carryOver.yearLastDay === yearLastDay,
  )!;
}

/** The Changes to the Carry-over with `id`, oldest first. */
async function changesOf(id: string) {
  return (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();
}

/** A `Worker changed` Event for `who`, as Worker publishes it, at `version`. */
const workerChanged = (
  who: (typeof seededWorkers)[number],
  version: number,
  changed: { startDate?: string; leavingDate?: string | null },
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

/** Asks for Leave of Annual leave for `who`, on `on`. */
async function asks(
  who: { id: string; name: string; email: string },
  firstDay: string,
  lastDay: string,
  on: string,
) {
  const added = await createTimeOffData(db, who, memoryPublisher()).addTimeOff(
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
}

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value;
  const defaultPolicy = (await policies.defaultPolicy()).id;
  await policies.setPolicyType(
    defaultPolicy,
    annual.id,
    settings(25, fiveForThreeMonths),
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

describe("Fixing a Carry-over again for a changed Start date or Leaving date", () => {
  it("pro-rates the stored Allowance and the cap afresh to a changed Start date, its rule unchanged, with a Change by System", async () => {
    const before = await carryOverOf(luka.id);
    expect(before).toMatchObject({ allowance: 25, leftOver: 25, days: 5 });

    // From 1 July: 184 of 2026's 365 days, 12.6 of 25 rounded up to 13,
    // and 2.5 of the cap of 5 rounded up to 3.
    await receive(
      db,
      workerChanged(luka, 2, { startDate: "2026-07-01" }),
      today,
    );

    expect(await carryOverOf(luka.id)).toEqual({
      ...before,
      leftOver: 13,
      days: 3,
    });
    const changes = await changesOf(before.id);
    expect(changes).toHaveLength(2);
    expect(changes[1]).toEqual(
      expect.objectContaining({
        kind: "edited",
        version: 2,
        by: SYSTEM,
        reason: "Start date changed",
        before: { leftOver: 25, days: 5 },
        after: { leftOver: 13, days: 3 },
      }),
    );
  });

  it("carries nothing for a Worker whose Leaving date now falls before the anchor day: the Carry-over stays, with no days", async () => {
    const before = await carryOverOf(lotte.id);

    // To 15 December: 349 of 2026's 365 days, 23.9 of 25 rounded up to 24.
    await receive(
      db,
      workerChanged(lotte, 2, { leavingDate: "2026-12-15" }),
      today,
    );

    expect(await carryOverOf(lotte.id)).toEqual({
      ...before,
      leftOver: 24,
      days: 0,
    });
    expect((await changesOf(before.id))[1]).toEqual(
      expect.objectContaining({
        by: SYSTEM,
        reason: "Leaving date changed",
        before: { leftOver: 25, days: 5 },
        after: { leftOver: 24, days: 0 },
      }),
    );
  });

  it("carries again when the Leaving date moves back past the anchor day", async () => {
    const { id } = await carryOverOf(lotte.id);

    await receive(db, workerChanged(lotte, 3, { leavingDate: null }), today);

    expect(await carryOverOf(lotte.id)).toMatchObject({
      leftOver: 25,
      days: 5,
    });
    expect((await changesOf(id))[2]).toEqual(
      expect.objectContaining({
        reason: "Leaving date changed",
        before: { leftOver: 24, days: 0 },
        after: { leftOver: 25, days: 5 },
      }),
    );
  });

  it("changes nothing for a repeated or an older Event", async () => {
    const changed = workerChanged(mariana, 3, { leavingDate: "2026-06-30" });
    await receive(db, changed, today);
    const fixed = await carryOverOf(mariana.id);
    expect(fixed).toMatchObject({ days: 0 });

    await receive(db, changed, today);
    await receive(db, workerChanged(mariana, 2, { leavingDate: null }), today);

    expect(await carryOverOf(mariana.id)).toEqual(fixed);
    expect(await changesOf(fixed.id)).toHaveLength(2);
  });

  it("changes nothing when neither date changes", async () => {
    const before = await carryOverOf(tendai.id);

    await receive(db, workerChanged(tendai, 2, {}), today);

    expect(await carryOverOf(tendai.id)).toEqual(before);
    expect(await changesOf(before.id)).toHaveLength(1);
  });

  it("runs on down the chain, fixing a closed year the days carried into it change", async () => {
    // Íñigo's 5 days in February 2027 use the 5 he carried out of 2026.
    await asks(inigo, "2027-02-01", "2027-02-05", today);
    // 2027's, by today's Policy: 30 days, of which 10 carry.
    await makeCarryOvers(db, "2028-01-05");
    const into2027 = await carryOverOf(inigo.id, "2027-12-31");
    expect(into2027).toMatchObject({ allowance: 30, leftOver: 30, days: 10 });

    // From 1 December 2026: 31 of 365 days, 2.1 of 25 rounded up to 2.5,
    // of which the cap of 5 cut to 0.4, rounded up to 0.5, carries; so 4.5
    // of February's 5 days come out of 2027's 30.
    await receive(
      db,
      workerChanged(inigo, 2, { startDate: "2026-12-01" }),
      "2028-01-10",
    );

    expect(await carryOverOf(inigo.id)).toMatchObject({
      leftOver: 2.5,
      days: 0.5,
    });
    expect(await carryOverOf(inigo.id, "2027-12-31")).toEqual({
      ...into2027,
      leftOver: 25.5,
    });
    expect((await changesOf(into2027.id)).slice(1)).toEqual([
      expect.objectContaining({
        by: SYSTEM,
        reason: "Carry-over into the year changed",
        before: { leftOver: 30 },
        after: { leftOver: 25.5 },
      }),
    ]);
  });
});
