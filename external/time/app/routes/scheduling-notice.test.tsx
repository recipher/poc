import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { pickDate } from "@poc/ui/testing";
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

// Notice, not tied to a Requirement, on the Balance card, in the Time
// off's dialog and in the booking, deciding, recording and changing
// warnings. The Default gives Annual leave Denmark's 1 month's notice and
// so much Allowance that nothing else warns. Sanne Visser works Monday to
// Friday; today is Monday 15 June 2026.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sanne = seededWorkers.find(({ name }) => name === "Sanne Visser")!;
const today = "2026-06-15";
let annual = "";

/** 6 to 17 July, asked for today: 3 weeks ahead. */
const short =
  "6–17 Jul was asked for 3 weeks ahead, less than 1 month’s notice";

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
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
          { kind: "notice", length: { amount: 1, unit: "months" } },
        ],
      },
    },
    setUpDay,
  );
});

/**
 * Sanne's Annual leave from `firstDay` to `lastDay`, asked for today, then
 * in `state`, all of it given on `givenOn`.
 */
async function asked(
  firstDay: string,
  lastDay: string,
  state: "requested" | "approved",
  givenOn = today,
) {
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
  await owner
    .updateTable("timeOff")
    .set({ state })
    .where("id", "=", result.value.id)
    .execute();
  await owner
    .updateTable("timeOffGiven")
    .set({ givenOn })
    .where("timeOffId", "=", result.value.id)
    .execute();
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

/** The Balance card's list of broken Limits for Annual leave. */
const limitsOnCard = async () => {
  const balances = within(
    await screen.findByRole("region", { name: "Balances" }),
  );
  await balances.findByText("Annual leave");
  return balances.queryAllByRole("list", { name: "Annual leave’s Limits" });
};

const opened = async () =>
  within(await screen.findByRole("dialog", { name: "Time off" }));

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

describe("notice on the card", () => {
  it("shows in amber in My time off, Team and the Time off's dialog, muted once agreed", async () => {
    const piece = await asked("2026-07-06", "2026-07-17", "requested");

    renderAt(`/my-time-off/2026`, data, ownerOf);
    const [limits] = await limitsOnCard();
    expect(within(limits!).getByText(short)).toHaveClass("text-amber-700");
    cleanup();
    renderAt(`/my-time-off/2026?timeoff=${piece.id}`, data, ownerOf);
    expect(
      within((await opened()).getByRole("list", { name: "Limits" })).getByText(
        short,
      ),
    ).toBeVisible();
    cleanup();
    renderAt(`/team/${sanne.id}`, data, approver);
    const [inTeam] = await limitsOnCard();
    expect(within(inTeam!).getByText(short)).toBeVisible();

    await owner
      .updateTable("timeOff")
      .set({ state: "approved" })
      .where("id", "=", piece.id)
      .execute();
    cleanup();
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      await screen.findByText(`${short}, agreed when it was approved`),
    ).toHaveClass("text-muted-foreground");
  });

  it("isn't shown for days asked for a month ahead", async () => {
    await asked("2026-07-06", "2026-07-17", "requested", "2026-06-01");
    renderAt(`/my-time-off/2026`, data, ownerOf);

    expect(await limitsOnCard()).toEqual([]);
  });
});

describe("notice in the warnings", () => {
  it("lists too little notice while booking, and still requests it", async () => {
    renderAt(`/my-time-off/2026`, data, ownerOf);

    const form = await pick("Monday 6 July 2026", "Friday 17 July 2026");
    expect(amber(form)).toEqual([
      "6–17 Jul is asked for 3 weeks ahead, less than 1 month’s notice",
    ]);
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    expect(
      await screen.findByLabelText(
        "Monday 6 July 2026: Working day, Annual leave (Requested)",
      ),
    ).toBeInTheDocument();
  });

  it("lists it for the Approver recording", async () => {
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    const form = await pick("Monday 6 July 2026", "Friday 17 July 2026");
    expect(amber(form)).toEqual([
      "6–17 Jul is asked for 3 weeks ahead, less than 1 month’s notice",
    ]);
  });

  it("counts it among what approving agrees to", async () => {
    await asked("2026-07-06", "2026-07-17", "requested");
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    const card = within(
      await screen.findByRole("article", { name: /Annual leave/ }),
    );
    expect(
      within(
        card.getByRole("group", { name: "1 thing approving it agrees to" }),
      ).getByText(short),
    ).toBeVisible();
  });

  it("names only the days a change adds, and nothing for giving days back", async () => {
    // 22 June to 3 July, asked for on 1 May, with notice enough.
    const piece = await asked(
      "2026-06-22",
      "2026-07-03",
      "requested",
      "2026-05-01",
    );
    renderAt(`/my-time-off/2026?timeoff=${piece.id}`, data, ownerOf);
    fireEvent.click(
      (await opened()).getByRole("button", { name: "Change dates" }),
    );
    let changing = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    await pickDate(changing.getByLabelText("Last day"), "2026-07-07");
    expect(
      [
        ...screen
          .getByRole("form", { name: "Change dates" })
          .querySelectorAll(".text-amber-700"),
      ].map(({ textContent }) => textContent),
    ).toEqual([
      "The 2 days added, 6–7 Jul, are asked for 3 weeks ahead, less than 1 month’s notice.",
    ]);
    fireEvent.click(changing.getByRole("button", { name: "Save" }));
    // On the card, only the days it added.
    await screen.findAllByText(/^6–7 Jul was asked/);
    cleanup();
    renderAt(`/my-time-off/2026`, data, ownerOf);
    const [limits] = await limitsOnCard();
    expect(
      [...within(limits!).getAllByRole("listitem")].map(
        ({ textContent }) => textContent,
      ),
    ).toEqual([
      "6–7 Jul was asked for 3 weeks ahead, less than 1 month’s notice",
    ]);

    cleanup();
    renderAt(`/my-time-off/2026?timeoff=${piece.id}`, data, ownerOf);
    fireEvent.click(
      (await opened()).getByRole("button", { name: "Change dates" }),
    );
    changing = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    await pickDate(changing.getByLabelText("Last day"), "2026-06-26");
    expect(
      screen
        .getByRole("form", { name: "Change dates" })
        .querySelectorAll(".text-amber-700"),
    ).toHaveLength(0);
  });
});
