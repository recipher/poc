// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Kysely } from "kysely";
import { describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { seedLeaveYears } from "./seed-leave-years.ts";
import { seedRecords } from "./seed-records.ts";
import { seedSteps } from "./seed-steps.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import type { DB } from "./types.ts";

// The Leave years by the Start date's seed, on a stage seeded before it,
// Steps included, that an Administrator has since worked on: it writes only
// on a Policy the seed alone has written, leaving any other as it is, with a
// warning, and gives a Worker who arrives on its deploy the closed Leave
// year the rest have before it moves South Korea's.

const today = "2026-06-15";
const maria = {
  id: "auth0|maria",
  name: "Maria Costa",
  email: "maria@example.com",
};
const lee = seededWorkers.find(({ name }) => name === "Lee Ji-woo")!;

/** Maria, an Administrator, adds Austria's Policy; Lee's Copy has just come. */
async function meanwhile(db: Kysely<DB>) {
  const added = await createPoliciesData(
    db,
    maria,
    memoryPublisher(),
  ).addPolicy({ country: "AT", region: null, accountId: null });
  if (!added.ok) throw new Error(added.failure);
  await db.deleteFrom("carryOvers").where("workerId", "=", lee.id).execute();
}

const { owner, warned } = await seededOn(
  today,
  seedRecords,
  seedSteps,
  meanwhile,
  seedLeaveYears,
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

describe("Time's Leave years by the Start date's guard", () => {
  it("leaves Austria's Policy, an Administrator's, as it is, and writes the rest", async () => {
    expect(
      await policies.policyAt({ country: "AT", region: null, accountId: null }),
    ).toMatchObject({
      leaveYear: null,
      entries: {},
    });
    expect(warned()).toEqual([
      expect.stringContaining("Leave years by the Start date in the AT Policy"),
    ]);
    const evergreen = seededAccount("Evergreen Maintenance");
    expect(
      await policies.policyAt({
        country: "JP",
        region: null,
        accountId: evergreen,
      }),
    ).toMatchObject({
      leaveYear: { from: "startDate", months: 6 },
    });
    expect(
      await policies.policyAt({ country: "KR", region: null, accountId: null }),
    ).toMatchObject({
      leaveYear: { from: "startDate", months: 0 },
    });
  });

  it("closes the last Leave year of a Worker who has just arrived before moving theirs", async () => {
    const closed = await owner
      .selectFrom("carryOvers")
      .select(["yearFirstDay", "yearLastDay", "monthsAfterStart"])
      .distinct()
      .where("workerId", "=", lee.id)
      .execute();

    expect(closed).toEqual([
      {
        yearFirstDay: "2025-01-01",
        yearLastDay: "2025-12-31",
        monthsAfterStart: null,
      },
    ]);
  });
});
