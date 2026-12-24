import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { makeCarryOvers } from "../data/carry-overs.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { renderAt } from "../test/render";

// Two Leave years sharing a `:year` (ADR 0106): 2026, from 1 January,
// closed on 5 January 2027, then the Default Policy's Leave year moved to
// 1 April on 1 February, so the one from 1 April 2026 counts only from
// 1 January to 31 March 2027. 25 days of Annual leave, 5 of them carrying
// for 3 months, with 2 weeks in one go asked of it, and 10 of Study leave.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const oliver = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
const today = "2027-02-01";

const reasonTo = (whose: string) =>
  `When the start of ${whose} Leave year moved, this Leave year was cut down to start the day after the last one that had ended, 1 Jan 2027. That leaves part of the Allowance.`;
const reason = reasonTo("your");

beforeAll(async () => {
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  const { id } = await policies.defaultPolicy();
  for (const [name, allowance] of [
    ["Annual leave", 25],
    ["Study leave", 10],
  ] as const) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(
      id,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
          ...(name === "Annual leave" && {
            schedulingRules: [
              {
                kind: "requirement",
                id: "01KH00000000000000000000R1",
                length: { amount: 2, unit: "weeks" },
              },
            ],
          }),
        },
      },
      "2026-01-01",
    );
  }
  await makeCarryOvers(db, "2027-01-05");
  await policies.setLeaveYear(id, { day: 1, month: 4 });
});

/** The Balance cards, each by its Type, its dates and what's in it. */
const cards = async () =>
  within(await screen.findByRole("region", { name: "Balances" }))
    .getAllByRole("listitem")
    .filter((item) => item.classList.contains("w-80"));

const ofOliver = {
  email: oliver.email,
  grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
  today,
};

describe("Two Leave years sharing a `:year`", () => {
  it("show on My time off, a Type's cards side by side in date order, over one calendar", async () => {
    renderAt("/my-time-off/2026", data, ofOliver);

    expect(
      (await cards()).map((card) => [
        within(card).getByText(/leave$/).textContent,
        within(card).getByText(/^\d+ \w+ \d{4} – \d+ \w+ \d{4}$/).textContent,
        within(card).queryByText(reason) !== null,
      ]),
    ).toEqual([
      ["Annual leave", "1 Jan 2026 – 31 Dec 2026", false],
      ["Annual leave", "1 Jan 2027 – 31 Mar 2027", true],
      ["Study leave", "1 Jan 2026 – 31 Dec 2026", false],
      ["Study leave", "1 Jan 2027 – 31 Mar 2027", true],
    ]);
    expect(
      screen.getByText(
        "Leave years 1 Jan 2026 – 31 Dec 2026 and 1 Jan 2027 – 31 Mar 2027",
      ),
    ).toBeVisible();
    // One calendar, January 2026 to March 2027.
    expect(screen.getAllByText(/^(January|March) 20\d\d$/)).toHaveLength(4);
  });

  it("show in Team, a Type's cards side by side, telling the Approver why one is short", async () => {
    renderAt(`/team/${oliver.id}/time-off/2026`, data, {
      email: "approver@example.com",
      grants: {
        [`worker:${oliver.id}`]: [
          "can_view",
          "can_manage_time",
          "can_decide_time",
        ],
      },
      policies,
      timeOff,
      today,
    });

    expect(
      (await cards()).map((card) => [
        within(card).getByText(/leave$/).textContent,
        within(card).getByText(/^\d+ \w+ \d{4} – \d+ \w+ \d{4}$/).textContent,
        within(card).queryByText(reasonTo("their")) !== null,
      ]),
    ).toEqual([
      ["Annual leave", "1 Jan 2026 – 31 Dec 2026", false],
      ["Annual leave", "1 Jan 2027 – 31 Mar 2027", true],
      ["Study leave", "1 Jan 2026 – 31 Dec 2026", false],
      ["Study leave", "1 Jan 2027 – 31 Mar 2027", true],
    ]);
    expect(
      within(screen.getByRole("navigation", { name: "Leave years" })).getByText(
        "1 Jan 2026 – 31 Mar 2027",
      ),
    ).toBeVisible();
    expect(screen.queryByText(reason)).toBeNull();
  });

  it("each have their own Requirements", async () => {
    renderAt("/my-time-off/2026", data, ofOliver);
    const shown = await cards();
    const lines = shown.slice(0, 2).map(
      (card) =>
        within(card).getByRole("list", {
          name: "Annual leave’s Requirements",
        }).textContent,
    );
    // 90 of 365 days: 2 weeks come to 2.4 days, rounded down to 2.
    expect(lines).toEqual([
      "2 weeks in one go: unmet",
      "2 days in one go: not yet booked",
    ]);
  });

  it("are spanned by the switcher, which steps past both", async () => {
    renderAt("/my-time-off/2026", data, ofOliver);
    const years = within(
      await screen.findByRole("navigation", { name: "Leave years" }),
    );
    expect(years.getByText("1 Jan 2026 – 31 Mar 2027")).toBeVisible();
    const goesTo = (name: string) =>
      years.getByRole("link", { name }).getAttribute("href");
    expect(goesTo("Previous Leave year")).toBe("/my-time-off/2025");
    expect(goesTo("Next Leave year")).toBe("/my-time-off/2027");
    cleanup();

    renderAt("/my-time-off/2027", data, ofOliver);
    const after = within(
      await screen.findByRole("navigation", { name: "Leave years" }),
    );
    expect(after.getByText("1 Apr 2027 – 31 Mar 2028")).toBeVisible();
    expect(
      after
        .getByRole("link", { name: "Previous Leave year" })
        .getAttribute("href"),
    ).toBe("/my-time-off/2026");
  });

  it("say in how the cut-down one's Entitlement is made up why it's a share", async () => {
    renderAt("/my-time-off", data, ofOliver);
    const [, cutDown] = await cards();
    fireEvent.click(within(cutDown!).getByRole("button"));
    expect(
      await screen.findByText(
        "The day after the last Leave year that had ended, 1 Jan 2027, leaves 90 of the Leave year’s 365 days, so it’s pro-rated to 6.5 days, rounded up to the nearest half day.",
      ),
    ).toBeVisible();
  });
});

describe("A cut-down Leave year in Entitlements", () => {
  const open = (url: string) =>
    renderAt(url, data, {
      email: alice.email,
      policies,
      entitlements,
      today,
    });

  it("gives the row only the dates it counts", async () => {
    open("/entitlements?q=oliver");
    const row = within(
      await screen.findByRole("table", { name: "Entitlements" }),
    ).getByRole("row", { name: /Oliver Bennett/ });
    expect(row).toHaveTextContent(/1 Jan 2027 –\s*31 Mar 2027/);
    expect(row).not.toHaveTextContent("1 Apr 2026");
  });

  it("says in the dialog why it's cut down, and that all that's left carries over", async () => {
    open("/entitlements?q=oliver");
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Adjust Oliver Bennett’s Annual leave",
      }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(reasonTo("their"))).toBeVisible();
    expect(
      dialog.getByText(/The day after the last Leave year that had ended/),
    ).toBeVisible();
    fireEvent.click(dialog.getByRole("radio", { name: /Next Leave year/ }));
    expect(
      dialog.getByText(
        "Next Leave year’s Carry-over is fixed when this one ends, on 31 Mar 2027. On 31 Mar: 6.5 days will carry over · 5 days will lapse, all that’s left of its own, usable to 31 Mar 2028, as this Leave year was cut down. An Adjustment made now is on top of it.",
      ),
    ).toBeVisible();
  });

  it("says among the Leave years ending that all that's left carries over", async () => {
    open("/entitlements?q=oliver&view=carry-overs");
    const ending = within(
      await screen.findByRole("table", {
        name: "Ending in the next three months",
      }),
    );
    const row = ending.getByRole("row", {
      name: "Oliver Bennett, Annual leave",
    });
    expect(row).toHaveTextContent(
      "31 Mar 202711.5+6.5all that’s left of its own, as this Leave year was cut down5 would lapse",
    );
  });
});

// Last: it closes the cut-down year.
describe("A cut-down Leave year that has closed", () => {
  it("has a row in the Carry-overs view, by the day it ended and all that was left of it", async () => {
    await makeCarryOvers(db, "2027-04-05");
    renderAt("/entitlements?q=oliver&view=carry-overs", data, {
      email: alice.email,
      policies,
      entitlements,
      today: "2027-04-06",
    });
    const row = within(
      await screen.findByRole("table", { name: "Carry-overs" }),
    ).getByRole("row", { name: "Oliver Bennett, Annual leave" });
    // 5 carried into it lapsed on its last day; its own 6.5 all carried,
    // though the Policy's Tier keeps 5 for 3 months.
    expect(row).toHaveTextContent(/31 Mar 2027.*\+6\.5.*31 Mar.*6\.5 unused/);
    expect(row).not.toHaveTextContent("Policy has changed");
  });
});
