// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimesheetData } from "../app/data/timesheet.server.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import { seedTimesheets } from "./seed-timesheets.ts";
import type { DB } from "./types.ts";

// The Timesheet seed's own guard: on a stage already seeded, it writes
// only while no Policy sets a Timesheet and Time holds no Timesheet day.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";
const now = new Date(`${today}T13:00:00Z`);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const hannah = seededWorkers.find(({ name }) => name === "Hannah Price")!.id;

const recorded = () =>
  owner.selectFrom("timesheetDays").select("workerId").execute();

beforeAll(async () => {
  await seedRecords(owner, today);
});

describe("Time's Timesheet seed's guard", () => {
  it("writes nothing while a Policy sets a Timesheet", async () => {
    const gb = (await policies.policyAt({
      country: "GB",
      region: null,
      accountId: null,
    }))!;
    await policies.setTimesheet(gb.id, { state: "optional" });

    await seedTimesheets(owner, today);

    expect(await recorded()).toEqual([]);
    expect(
      await policies.policyAt({ country: "ES", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("writes nothing while Time holds a Timesheet day, with no Policy setting one", async () => {
    const gb = (await policies.policyAt({
      country: "GB",
      region: null,
      accountId: null,
    }))!;
    const saved = await createTimesheetData(
      owner,
      SYSTEM,
      memoryPublisher(),
    ).saveDay(
      {
        workerId: hannah,
        date: "2026-06-12",
        stretches: [{ start: "09:00", end: "17:00" }],
        notWorked: false,
        version: 0,
      },
      now,
    );
    expect(saved.ok).toBe(true);
    await policies.setTimesheet(gb.id, null);

    await seedTimesheets(owner, today);

    expect(await recorded()).toEqual([{ workerId: hannah }]);
    expect(
      await policies.policyAt({ country: "ES", region: null, accountId: null }),
    ).toBeUndefined();
  });
});
