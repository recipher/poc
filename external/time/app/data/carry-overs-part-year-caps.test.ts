// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// A Tier's cap is cut by the closed Leave year's whole pro-rating figure
// (ADR 0088): the share of the year the Worker was employed, each period
// weighted by its Working pattern ratio, rounded up as the Allowance is.
// A Carry-over made before keeps pattern-only pro-rating when fixed again.
// Carry-overs out of 2026 (365 days) are made on 5 January 2027, under the
// Default Policy.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Joins on 3 July 2026: 182 of 2026's 365 days. */
const joiner = worker("Sanne Visser");
/** Joins on 3 July 2026 and works half-time. */
const halfTimeJoiner = worker("Luka Kovačević");
/** Employed and full-time all year. */
const fullYear = worker("Lotte Peeters");
/** Employed all year, until the Start date is moved to 3 July 2026. */
const movedStart = worker("Tendai Moyo");
/** As `movedStart`, but their Carry-over was made before caps were cut. */
const madeBefore = worker("Mariana Quispe");

const madeOn = "2027-01-05";
const today = "2027-01-11";

let days: { id: string };
let hours: { id: string };

/** A `Worker changed` Event for `who`, as Worker publishes it, at `version`. */
const workerChanged = (
  who: (typeof seededWorkers)[number],
  version: number,
  changed: { startDate?: string },
) => ({
  source: "poc.worker" as const,
  detailType: "Worker changed" as const,
  detail: {
    id: `01KH0000000000000000001${who.id.slice(-1)}${String(version).padStart(2, "0")}`,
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

/** The Worker's Carry-over of `typeId` out of 2026. */
const carryOverOf = async (workerId: string, typeId: string) =>
  (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === "2026-12-31",
  )!;

/** 20 days a Leave year, up to 5 carrying for 3 months. */
const inDays: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 20,
    carryOver: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: 3 }] },
  },
};

/** 100 hours a Leave year, up to 40 carrying for 3 months. */
const inHours: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "hours",
    allowance: 6000,
    carryOver: { ...noCarryOver, tiers: [{ cap: 2400, expiryMonths: 3 }] },
  },
};

beforeAll(async () => {
  const { id: defaultPolicy } = await policies.defaultPolicy();
  await policies.setStandardDay(defaultPolicy, 480, "2026-01-01");
  const addedDays = await policies.addType({ name: "Days", family: "leave" });
  const addedHours = await policies.addType({ name: "Hours", family: "leave" });
  if (!addedDays.ok || !addedHours.ok) throw new Error("Refused");
  days = addedDays.value;
  hours = addedHours.value;
  for (const [typeId, settings] of [
    [days.id, inDays],
    [hours.id, inHours],
  ] as const) {
    const set = await policies.setPolicyType(
      defaultPolicy,
      typeId,
      settings,
      setUpDay,
    );
    if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  }
  // Five days a fortnight: half the Full-time week.
  const added = await patterns.addPattern(
    {
      workerId: halfTimeJoiner.id,
      from: "2025-12-29",
      weeks: 2,
      minutes: [480, 480, 480, 0, 0, 0, 0, 480, 480, 0, 0, 0, 0, 0],
    },
    "2026-06-15",
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  for (const who of [joiner, halfTimeJoiner]) {
    await receive(
      db,
      workerChanged(who, 2, { startDate: "2026-07-03" }),
      "2026-06-15",
    );
  }
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await makeCarryOvers(db, madeOn);
});

/**
 * The caps the first Tier part of `workerId`'s Carry-over of `typeId`
 * out of 2026 stores: the rule's whole, and as pro-rated.
 */
const storedCaps = (workerId: string, typeId: string) =>
  owner
    .selectFrom("carryOverTierParts as part")
    .innerJoin("carryOvers", "carryOvers.id", "part.carryOverId")
    .select([
      "part.cap",
      "part.capMinutes",
      "part.proRatedCap",
      "part.proRatedCapMinutes",
    ])
    .where("carryOvers.workerId", "=", workerId)
    .where("carryOvers.typeId", "=", typeId)
    .where("carryOvers.yearFirstDay", "=", "2026-01-01")
    .where("part.tier", "=", 1)
    .executeTakeFirstOrThrow();

describe("a Tier's cap pro-rated for the part of the year employed", () => {
  it("cuts a part-year Worker's cap by the share of the year employed, in days", async () => {
    // 20 × 182/365 = 9.97, rounded up to 10 left; 5 × 182/365 = 2.49,
    // rounded up to a cap of 2.5. The rule is stored whole.
    expect(await carryOverOf(joiner.id, days.id)).toMatchObject({
      rule: { tiers: [{ cap: 5 }] },
      leftOver: 10,
      days: 2.5,
    });
    expect(await storedCaps(joiner.id, days.id)).toEqual({
      cap: "5.0",
      capMinutes: null,
      proRatedCap: "2.5",
      proRatedCapMinutes: null,
    });
  });

  it("cuts a part-year Worker's cap by the share of the year employed, in hours", async () => {
    // 6000 × 182/365 = 2991.8, rounded up to 2992 minutes left; 2400 ×
    // 182/365 = 1196.7, rounded up to a cap of 1197.
    expect(await carryOverOf(joiner.id, hours.id)).toMatchObject({
      unit: "hours",
      rule: { tiers: [{ cap: 2400 }] },
      leftOver: 2992,
      days: 1197,
    });
    expect(await storedCaps(joiner.id, hours.id)).toEqual({
      cap: null,
      capMinutes: 2400,
      proRatedCap: null,
      proRatedCapMinutes: 1197,
    });
  });

  it("cuts a part-year part-timer's cap by both the share employed and the pattern", async () => {
    // 182/365 × ½: 20 × 0.249 = 4.99, rounded up to 5 left; 5 × 0.249 =
    // 1.25, rounded up to a cap of 1.5.
    expect(await carryOverOf(halfTimeJoiner.id, days.id)).toMatchObject({
      leftOver: 5,
      days: 1.5,
    });
  });

  it("leaves a full-year, full-time Worker's cap whole", async () => {
    expect(await carryOverOf(fullYear.id, days.id)).toMatchObject({
      leftOver: 20,
      days: 5,
    });
    expect(await carryOverOf(fullYear.id, hours.id)).toMatchObject({
      leftOver: 6000,
      days: 2400,
    });
  });

  it("re-cuts the cap when the Start date of a closed year changes", async () => {
    expect(await carryOverOf(movedStart.id, days.id)).toMatchObject({
      leftOver: 20,
      days: 5,
    });

    await receive(
      db,
      workerChanged(movedStart, 2, { startDate: "2026-07-03" }),
      today,
    );

    expect(await carryOverOf(movedStart.id, days.id)).toMatchObject({
      rule: { tiers: [{ cap: 5 }] },
      leftOver: 10,
      days: 2.5,
    });
    expect(await storedCaps(movedStart.id, days.id)).toMatchObject({
      cap: "5.0",
      proRatedCap: "2.5",
    });
  });

  it("keeps pattern-only pro-rating for a Carry-over made before, fixed again", async () => {
    // As the server before this made it: caps never cut for part year.
    await sql`update carry_overs set caps_pro_rated_part_year = false where worker_id = ${madeBefore.id}`.execute(
      owner,
    );

    await receive(
      db,
      workerChanged(madeBefore, 2, { startDate: "2026-07-03" }),
      today,
    );

    expect(await carryOverOf(madeBefore.id, days.id)).toMatchObject({
      leftOver: 10,
      days: 5,
    });
  });
});
