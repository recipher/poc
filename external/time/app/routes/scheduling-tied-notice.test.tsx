import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// Notice tied to a Requirement on the Balance card and in the booking,
// recording and deciding warnings: Denmark complete, 3 weeks in one go
// between 1 May and 30 September, at least 1 week in one Block, 3
// months' notice for the 3 weeks and 1 month otherwise, its Leave year
// from 1 September. The Default gives Annual leave them, with so much
// Allowance that nothing else warns. Sanne Visser works Monday to Friday;
// today is Thursday 14 May 2026, in the Leave year from 1 September 2025.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
const today = "2026-05-14";
const summerId = "01JREQUIREMENT0000000000DK";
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
            id: summerId,
            length: { amount: 3, unit: "weeks" },
            season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
          },
          { kind: "shortestBlock", length: { amount: 1, unit: "weeks" } },
          {
            kind: "notice",
            length: { amount: 3, unit: "months" },
            tiedTo: summerId,
          },
          { kind: "notice", length: { amount: 1, unit: "months" } },
        ],
      },
    },
    setUpDay,
  );
});

/** Sanne's Annual leave from `firstDay` to `lastDay`, asked for today. */
async function asked(firstDay: string, lastDay: string) {
  const result = await timeOff.addTimeOff(
    {
      workerId: sanne.id,
      typeId: annual,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

afterEach(async () => {
  cleanup();
  await owner
    .updateTable("timeOff")
    .set({ state: "cancelled" })
    .where("workerId", "=", sanne.id)
    .execute();
});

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

/** The lines of the Balance card's list of broken Limits for Annual leave. */
const limitLines = async () => {
  const balances = within(
    await screen.findByRole("region", { name: "Balances" }),
  );
  await balances.findByText("Annual leave");
  const list = balances.queryByRole("list", { name: "Annual leave’s Limits" });
  return list
    ? within(list)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent)
    : [];
};

/** The day on the calendar whose label starts with `day`. */
const dayButton = async (day: string) =>
  (await screen.findAllByLabelText(new RegExp(`^${day}:`)))[0]!;

/** Clicks a first and a last day on the calendar, and gives the form. */
async function pick(first: string, last: string) {
  fireEvent.click(await dayButton(first));
  fireEvent.click(await dayButton(last));
  return within(await screen.findByRole("form", { name: "Time off" }));
}

/** The amber lines in a form's "What it counts". */
const amber = (form: ReturnType<typeof within>) =>
  [
    ...form
      .getByRole("region", { name: "What it counts" })
      .querySelectorAll(".text-amber-700"),
  ].map(({ textContent }) => textContent);

const forSummer = "3 months’ notice for the 3 weeks between 1 May and 30 Sep";
const otherwise = "1 month’s notice otherwise";

describe("notice tied to a Requirement on the card", () => {
  it("holds for the summer's Block, and the untied one for the rest, in My time off and Team", async () => {
    // The summer's 3 weeks, 6 to 24 July, and a week in June.
    await asked("2026-07-06", "2026-07-24");
    await asked("2026-06-01", "2026-06-05");
    const lines = [
      `1–5 Jun was asked for 2 weeks and 4 days ahead, less than ${otherwise}`,
      `6–24 Jul was asked for 1 month and 22 days ahead, less than ${forSummer}`,
    ];

    renderAt("/my-time-off/2025", data, ownerOf);
    expect(await limitLines()).toEqual(lines);
    cleanup();
    renderAt(`/team/${sanne.id}/2025`, data, approver);
    expect(await limitLines()).toEqual(lines);
  });
});

describe("notice tied to a Requirement in the warnings", () => {
  it("names the notice that holds while booking", async () => {
    renderAt("/my-time-off/2025", data, ownerOf);

    let form = await pick("Monday 6 July 2026", "Friday 24 July 2026");
    expect(amber(form)).toEqual([
      `6–24 Jul is asked for 1 month and 22 days ahead, less than ${forSummer}`,
    ]);
    cleanup();
    renderAt("/my-time-off/2025", data, ownerOf);
    form = await pick("Monday 1 June 2026", "Friday 5 June 2026");
    expect(amber(form)).toEqual([
      `1–5 Jun is asked for 2 weeks and 4 days ahead, less than ${otherwise}`,
    ]);
  });

  it("names it for the Approver recording, and deciding", async () => {
    renderAt(`/team/${sanne.id}/2025`, data, approver);
    const form = await pick("Monday 6 July 2026", "Friday 24 July 2026");
    expect(amber(form)).toEqual([
      `6–24 Jul is asked for 1 month and 22 days ahead, less than ${forSummer}`,
    ]);

    cleanup();
    await asked("2026-07-06", "2026-07-24");
    renderAt(`/team/${sanne.id}/2025`, data, approver);
    const card = within(
      await screen.findByRole("article", { name: /Annual leave/ }),
    );
    expect(
      within(
        card.getByRole("group", { name: "1 thing approving it agrees to" }),
      ).getByRole("listitem"),
    ).toHaveTextContent(
      `6–24 Jul was asked for 1 month and 22 days ahead, less than ${forSummer}`,
    );
  });
});
