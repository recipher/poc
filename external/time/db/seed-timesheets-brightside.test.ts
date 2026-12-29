// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import { seedTimesheets } from "./seed-timesheets.ts";
import type { DB } from "./types.ts";

// Callum Reid's week is recorded through a Policy of Brightside Homes' in
// the United Kingdom the seed adds and removes. On a stage that already
// has one, the seed leaves it be and Callum's week out, and seeds the rest.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const brightside = seededAccount("Brightside Homes");
const named = (wanted: string) =>
  seededWorkers.find(({ name }) => name === wanted)!.id;

const recordedBy = (workerId: string) =>
  owner
    .selectFrom("timesheetDays")
    .select("date")
    .where("workerId", "=", workerId)
    .execute();

beforeAll(async () => {
  await seedRecords(owner, today);
});

describe("Time's Timesheet seed, with Brightside Homes' UK Policy already there", () => {
  it("leaves the Policy as it is and Callum's week out, and seeds the rest", async () => {
    const added = await policies.addPolicy({
      country: "GB",
      region: null,
      accountId: brightside,
    });
    if (!added.ok) throw new Error(added.failure);
    const before = await policies.policyAt({
      country: "GB",
      region: null,
      accountId: brightside,
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await seedTimesheets(owner, today);

    expect(warn).toHaveBeenCalledWith(
      "Time's seed left out Callum Reid's Timesheet: Brightside Homes already has a Policy in the United Kingdom",
    );

    expect(
      await policies.policyAt({
        country: "GB",
        region: null,
        accountId: brightside,
      }),
    ).toEqual(before);
    expect(await recordedBy(named("Callum Reid"))).toEqual([]);
    expect((await recordedBy(named("Sanne Visser"))).length).toBeGreaterThan(0);
  });
});
