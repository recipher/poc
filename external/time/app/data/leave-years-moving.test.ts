// @vitest-environment node
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import { toolFixtures } from "../test/tool-fixtures.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";

// How many Workers' Leave years a Policy moves when it starts them on
// another day (ADR 0106), counted before it's saved. Each case has its own
// Country, with no Workers but those it makes.

const team = await toolFixtures();
const { db, owner, alice } = team;
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const today = "2027-06-01";
const acme = seededAccount("Acme Construction");
const cobalt = seededAccount("Cobalt Facilities");

const january: LeaveYear = { day: 1, month: 1 };
const april: LeaveYear = { day: 1, month: 4 };

/** A Worker in `country`, of `accountId`, if any. */
async function workerIn(
  country: Country,
  more: { accountId?: string; archived?: boolean } = {},
) {
  const worker = await team.aWorker();
  await owner
    .updateTable("workerCopies")
    .set({ country, ...more })
    .where("id", "=", worker.id)
    .execute();
  return worker;
}

/** Adds the Policy at a layer, starting its Leave year on `leaveYear`, if any. */
async function policyAt(
  country: Country,
  accountId: string | null,
  leaveYear?: LeaveYear,
) {
  const added = await policies.addPolicy({ country, region: null, accountId });
  if (!added.ok) throw new Error("The Policy was refused");
  if (leaveYear) await policies.setLeaveYear(added.value.id, leaveYear);
  return added.value;
}

const moving = (
  country: Country | null,
  accountId: string | null,
  leaveYear: LeaveYear,
) =>
  policies.leaveYearsMoving(
    { country, region: null, accountId },
    leaveYear,
    today,
  );

describe("How many Workers' Leave years move", () => {
  it("counts those the Policy starts, not those a lower Policy does, nor Archived ones", async () => {
    await workerIn("AO");
    await workerIn("AO", { accountId: acme });
    await workerIn("AO", { accountId: cobalt });
    await workerIn("AO", { archived: true });
    await policyAt("AO", null);
    // Acme's Policy there leaves the Leave year to the Country's.
    await policyAt("AO", acme);
    expect(await moving("AO", null, april)).toBe(3);

    await policyAt("AO", cobalt, january);
    expect(await moving("AO", null, april)).toBe(2);
    expect(await moving("AO", acme, april)).toBe(1);
  });

  it("leaves out of the Default's those in a Country with its own", async () => {
    const all = await moving(null, null, april);
    await workerIn("BI");
    expect(await moving(null, null, april)).toBe(all + 1);
    await policyAt("BI", null, january);
    expect(await moving(null, null, april)).toBe(all);
  });

  it("is nobody where the day is the one it starts on already", async () => {
    await workerIn("BJ");
    await policyAt("BJ", null);
    expect(await moving("BJ", null, january)).toBe(0);
  });

  it("counts them for the layer above's, handed back to, and for a Policy not yet added", async () => {
    await workerIn("BW", { accountId: acme });
    expect(await moving("BW", acme, april)).toBe(1);
    await policyAt("BW", acme, april);
    expect(await moving("BW", acme, january)).toBe(1);
  });

  it("counts them where the kind of Leave year changes, either way, but not one it leaves where it was", async () => {
    // One started on a 1 January, so either kind draws the same years.
    const [ada, kenji] = [await workerIn("BF"), await workerIn("BF")];
    const starts = (id: string, startDate: string) =>
      owner
        .updateTable("workerCopies")
        .set({ startDate })
        .where("id", "=", id)
        .execute();
    await starts(ada.id, "2024-01-01");
    await starts(kenji.id, "2024-04-01");
    const policy = await policyAt("BF", null, january);
    const byStart = (months: number): LeaveYear => ({
      from: "startDate",
      months,
    });
    expect(await moving("BF", null, byStart(0))).toBe(1);
    expect(await moving("BF", null, byStart(6))).toBe(2);
    // 9 months after 1 April is 1 January; after 1 January, 1 October.
    expect(await moving("BF", null, byStart(9))).toBe(1);

    await policies.setLeaveYear(policy.id, byStart(0));
    expect(await moving("BF", null, january)).toBe(1);
    expect(await moving("BF", null, byStart(0))).toBe(0);
    expect(await moving("BF", null, byStart(6))).toBe(2);
  });

  it("counts a Worker with a closed Leave year, and writes and announces nothing", async () => {
    const annual: TypeSettings = {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    };
    const added = await team.policies.addType({
      name: "Yearly leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("The Type was refused");
    const typeId = added.value.id;
    const { id } = await team.policies.defaultPolicy();
    await team.policies.setPolicyType(id, typeId, annual, "2026-01-01");
    const worker = await workerIn("CV");
    const policy = await policyAt("CV", null);
    await owner
      .updateTable("carryOverGoLive")
      .set({ goLive: "2026-12-01" })
      .execute();
    await makeCarryOvers(db, "2027-01-05");
    const closed = await readCarryOvers(db, [worker.id]);
    expect(closed).toMatchObject([
      { typeId, yearFirstDay: "2026-01-01", yearLastDay: "2026-12-31" },
    ]);

    expect(await moving("CV", null, april)).toBe(1);
    // By the Start date too, the next after the closed one cut down, and
    // back to the day it closed on, nobody.
    const { startDate } = await owner
      .selectFrom("workerCopies")
      .select("startDate")
      .where("id", "=", worker.id)
      .executeTakeFirstOrThrow();
    expect(startDate.slice(5)).not.toBe("01-01");
    expect(await moving("CV", null, { from: "startDate", months: 0 })).toBe(1);

    expect(
      await policies.policyAt({ country: "CV", region: null, accountId: null }),
    ).toEqual(policy);
    expect(await readCarryOvers(db, [worker.id])).toEqual(closed);

    // Once it's saved they've moved, and nobody is told.
    await policies.setLeaveYear(policy.id, april);
    expect(await moving("CV", null, april)).toBe(0);
    await policies.setLeaveYear(policy.id, { from: "startDate", months: 0 });
    expect(await moving("CV", null, january)).toBe(1);
    expect(await moving("CV", null, { from: "startDate", months: 0 })).toBe(0);
    expect(publisher.published).toEqual([]);
  });
});
