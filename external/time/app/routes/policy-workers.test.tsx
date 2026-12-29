import { memoryPublisher } from "@poc/events/server";
import type { WorkerRecord } from "@poc/events";
import { screen, within } from "@testing-library/react";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { makeCarryOvers } from "../data/carry-overs.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { noCarryOver } from "../lib/policies";
import { leaveYearFixtures } from "../test/leave-year-fixtures";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// The Workers under Denmark's Policy on 15 June 2027, each with what their
// Entitlements come to once their Time off has had its say: Leave 1 is 25
// days, 5 of them carried out of 2026 to use by 31 March, and Leave 2 is 25
// earned monthly, paused by Leave 3.

const { db, owner, alice, policies, time, counted, hired, asks } =
  await leaveYearFixtures();
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const today = "2027-06-15";

/** Took 3 of the 5 days carried by 31 March. */
let using: WorkerRecord;
/** On Leave 3 all April. */
let away: WorkerRecord;

beforeAll(async () => {
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  const added = await policies.addPolicy({
    country: "DK",
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error("Denmark was refused");
  using = await hired("2020-01-06", { country: "DK" });
  away = await hired("2020-01-06", { country: "DK" });
  const carried = await counted();
  await makeCarryOvers(db, "2027-01-05");
  const pausing = await policies.addType({ name: "Leave 3", family: "leave" });
  if (!pausing.ok) throw new Error("Leave 3 was refused");
  await counted({
    accrual: "monthly",
    pausedBy: [pausing.value.id],
    carryOver: noCarryOver,
  });
  await policies.setPolicyType(
    (await policies.defaultPolicy()).id,
    pausing.value.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: { per: "none" },
    },
    setUpDay,
  );
  await asks(using, carried, "2027-03-10", "2027-03-12");
  await asks(away, pausing.value.id, "2027-04-01", "2027-04-30");
});

/** `worker`'s row of the Workers under the Policy. */
async function rowOf({ name }: WorkerRecord) {
  renderAt("/policies/DK", time, {
    email: alice.email,
    policies,
    entitlements,
    today,
  });
  const list = await screen.findByRole("list", {
    name: "Workers under this Policy",
  });
  return within(list).getByRole("link", { name }).closest("li");
}

describe("the Workers under a Policy", () => {
  it("have the days carried over that lapsed taken off, but for those used in time", async () => {
    expect(await rowOf(using)).toHaveTextContent(
      "Leave 1 28 days (25 +5 carried from 2026 −2 lapsed)",
    );
  });

  it("have what a paused Accrual cuts taken off, to two places", async () => {
    // April is a twelfth of the 25 days: 2.08.
    expect(await rowOf(away)).toHaveTextContent(
      "Leave 2 22.92 days (25 −2.08 paused)",
    );
  });
});
