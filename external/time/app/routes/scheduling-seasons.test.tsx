import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// A Requirement with a Season on the Balance card: Denmark's 3 weeks in
// one go between 1 May and 30 September, its Leave year from 1
// September, so each summer's Season belongs to the Leave year from the
// September before and runs past its end. The Default gives Annual leave
// it, with so much Allowance that nothing else warns. Sanne Visser works
// Monday to Friday, employed since 2021.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
let annual = "";

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  await policies.setLeaveYear(id, { day: 1, month: 9 });
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value.id;
  await policies.setPolicyType(
    id,
    annual,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 100,
        carryOver: noCarryOver,
        schedulingRules: [
          {
            kind: "requirement",
            id: "01JREQUIREMENT0000000000DK",
            length: { amount: 3, unit: "weeks" },
            season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
          },
        ],
      },
    },
    setUpDay,
  );
  // Monday 7 to Friday 25 September 2026, Approved: 3 weeks in the
  // Leave year from 1 September 2026, inside the summer before's Season.
  const result = await timeOff.addTimeOff(
    {
      workerId: sanne.id,
      typeId: annual,
      firstDay: "2026-09-07",
      lastDay: "2026-09-25",
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-06-15",
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  await owner
    .updateTable("timeOff")
    .set({ state: "approved" })
    .where("id", "=", result.value.id)
    .execute();
});

afterEach(() => cleanup());

const ownerOn = (today: string) => ({
  email: sanne.email,
  grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
  today,
});

const approverOn = (today: string) => ({
  email: "approver@example.com",
  grants: {
    [`worker:${sanne.id}`]: [
      "can_view",
      "account_approver",
      "can_manage_time",
      "can_decide_time",
    ],
  } as Grants,
  policies,
  timeOff,
  today,
});

/** The lines of the Balance card's list of Requirements for Annual leave. */
const requirementLines = async () => {
  const balances = within(
    await screen.findByRole("region", { name: "Balances" }),
  );
  await balances.findByText("Annual leave");
  const list = balances.queryByRole("list", {
    name: "Annual leave’s Requirements",
  });
  return list
    ? within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    : [];
};

const summer = "3 weeks in one go between 1 May and 30 Sep";

describe("a Requirement whose Season runs past its Leave year's end", () => {
  it("stays on the current card until the Season closes, each giving its Season's dates", async () => {
    renderAt("/my-time-off/2026", data, ownerOn("2026-09-01"));
    expect(await requirementLines()).toEqual([
      "3 weeks in one go, 1 May–30 Sep 2026: booked, 7–25 Sep",
      "3 weeks in one go, 1 May–30 Sep 2027: not yet booked",
    ]);

    cleanup();
    renderAt(`/team/${sanne.id}/2026`, data, approverOn("2026-09-01"));
    expect(await requirementLines()).toEqual([
      "3 weeks in one go, 1 May–30 Sep 2026: booked, 7–25 Sep",
      "3 weeks in one go, 1 May–30 Sep 2027: not yet booked",
    ]);

    // Not on its own year's card meanwhile.
    cleanup();
    renderAt("/my-time-off/2025", data, ownerOn("2026-09-01"));
    expect(await requirementLines()).toEqual([]);
  });

  it("then shows on its own year's card, as met", async () => {
    renderAt("/my-time-off/2025", data, ownerOn("2026-10-01"));
    expect(await requirementLines()).toEqual([`${summer}: met, 7–25 Sep`]);

    cleanup();
    renderAt("/my-time-off/2026", data, ownerOn("2026-10-01"));
    expect(await requirementLines()).toEqual([`${summer}: not yet booked`]);
  });
});
