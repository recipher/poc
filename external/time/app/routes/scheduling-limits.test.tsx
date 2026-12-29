import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// Broken Limits of a Type's Scheduling rules, on its Balance card in My
// time off and on a Worker's page in Team, and in the Time off's dialog.
// The Default gives Annual leave France's most in one Block, 4 weeks;
// Volunteering has no rules. Sanne Visser works Monday to Friday.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
const today = "2026-06-15";

const types: Record<string, string> = {};

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  for (const name of ["Annual leave", "Volunteering"]) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    types[name] = added.value.id;
    await policies.setPolicyType(
      id,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 30,
          carryOver: noCarryOver,
          ...(name === "Annual leave" && {
            schedulingRules: [
              { kind: "mostInOneBlock", length: { amount: 4, unit: "weeks" } },
            ],
          }),
        },
      },
      setUpDay,
    );
  }
});

/** Sanne's Time off of `type`, asked for, then in `state`. */
async function asked(
  type: string,
  firstDay: string,
  lastDay: string,
  state: "requested" | "approved",
) {
  const result = await timeOff.addTimeOff(
    {
      workerId: sanne.id,
      typeId: types[type]!,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  await owner
    .updateTable("timeOff")
    .set({ state })
    .where("id", "=", result.value.id)
    .execute();
  return result.value;
}

const ownerOf = {
  email: sanne.email,
  grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
  today,
};

const approver = {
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
};

/** The Balance card's list of broken Limits for `type`. */
const limitsOn = async (type: string) => {
  const balances = within(
    await screen.findByRole("region", { name: "Balances" }),
  );
  await balances.findByText(type);
  return balances.queryAllByRole("list", { name: `${type}’s Limits` });
};

describe("a broken Limit", () => {
  it("shows in amber on the card in My time off and Team, and in the Time off's dialog, muted once agreed", async () => {
    // 3 to 28 August, Approved, then 31 August, Requested: one Block of
    // 21 Working days, 4 weeks and 1 day.
    const approved = await asked(
      "Annual leave",
      "2026-08-03",
      "2026-08-28",
      "approved",
    );
    const grown = await asked(
      "Annual leave",
      "2026-08-31",
      "2026-08-31",
      "requested",
    );
    // Volunteering in one go, longer still, but with no rules.
    await asked("Volunteering", "2026-10-05", "2026-11-06", "approved");
    const line =
      "3–31 Aug is 4 weeks and 1 day in one Block, more than 4 weeks";

    renderAt(`/my-time-off/2026`, data, ownerOf);
    const [limits] = await limitsOn("Annual leave");
    const shown = within(limits!).getByText(line);
    expect(shown).toHaveClass("text-amber-700");
    expect(await limitsOn("Volunteering")).toEqual([]);
    cleanup();
    renderAt(`/my-time-off/2026?timeoff=${approved.id}`, data, ownerOf);
    const dialog = within(
      await screen.findByRole("dialog", { name: "Time off" }),
    );
    expect(
      within(dialog.getByRole("list", { name: "Limits" })).getByText(line),
    ).toBeVisible();

    cleanup();
    renderAt(`/team/${sanne.id}`, data, approver);
    const [inTeam] = await limitsOn("Annual leave");
    expect(within(inTeam!).getByText(line)).toBeVisible();

    await owner
      .updateTable("timeOff")
      .set({ state: "approved" })
      .where("id", "=", grown.id)
      .execute();
    cleanup();
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      await screen.findByText(`${line}, agreed when it was approved`),
    ).toHaveClass("text-muted-foreground");
  });
});
