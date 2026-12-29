// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { noCarryOver } from "../app/lib/policies.ts";
import { seedRecords } from "./seed-records.ts";
import { seedWorkingPatterns } from "./seed-working-patterns.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// The Working patterns and hours seed's own guard: on a stage already seeded, it writes only
// while Time holds no Working pattern, no Policy but the Default sets a
// Standard day and none counts a Type in hours: an Administrator who has
// begun with them keeps what they set.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

const patterns = () =>
  owner.selectFrom("workingPatterns").select("id").execute();

beforeAll(async () => {
  await seedRecords(owner, today);
});

describe("the Working patterns and hours seed's guard", () => {
  it("writes nothing while a Policy but the Default sets a Standard day", async () => {
    const japan = (await policies.policyAt({
      country: "JP",
      region: null,
      accountId: null,
    }))!;
    await policies.setStandardDay(japan.id, 420, today);

    await seedWorkingPatterns(owner, today);

    expect(await patterns()).toEqual([]);
    await policies.setStandardDay(japan.id, null, today);
  });

  it("writes nothing while a Policy counts a Type in hours", async () => {
    const japan = (await policies.policyAt({
      country: "JP",
      region: null,
      accountId: null,
    }))!;
    const annual = (await policies.listTypes()).find(
      ({ name }) => name === "Annual leave",
    )!;
    const settings = japan.entries[annual.id];
    if (!settings || settings === "withdrawn") throw new Error("No setting");
    await policies.setPolicyType(
      japan.id,
      annual.id,
      {
        ...settings,
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 4800,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );

    await seedWorkingPatterns(owner, today);

    expect(await patterns()).toEqual([]);
  });
});
