import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { pickDate } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver, type WaitingPeriodSetting } from "../lib/policies";
import type { SchedulingRule } from "../lib/scheduling";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";

// Requirements of a Type's Scheduling rules with no Season: a line on its
// Balance card in My time off and on a Worker's page in Team, the cut
// down one in "How this Entitlement is made up", and, while booking,
// cancelling and changing dates, what that does to them, never refusing.
// The Default gives Annual leave Belgium's 1 week at any time, its Leave
// year a calendar year, and so much Allowance that nothing else warns.
// Sanne Visser works Monday to Friday, employed since 2021.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());

const sanne = worker("Sanne Visser");
const today = "2026-06-15";
const aWeekInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "01JREQUIREMENT0000000000BE",
  length: { amount: 1, unit: "weeks" },
};
const twoWeeksInTotal: SchedulingRule = {
  kind: "total",
  id: "01JREQUIREMENT0000000000TT",
  length: { amount: 2, unit: "weeks" },
};
let annual = "";

beforeAll(async () => {
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Annual leave was refused");
  annual = added.value.id;
  await offered();
});

async function offered({
  waitingPeriod = "none",
  schedulingRules = [aWeekInOneGo],
}: {
  waitingPeriod?: WaitingPeriodSetting;
  schedulingRules?: SchedulingRule[];
} = {}) {
  const { id } = await policies.defaultPolicy();
  const set = await policies.setPolicyType(
    id,
    annual,
    {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 100,
        carryOver: noCarryOver,
        schedulingRules,
        waitingPeriod,
      },
    },
    setUpDay,
  );
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
}

/** Sanne's Annual leave from `firstDay` to `lastDay`, asked for, then in `state`. */
async function asked(
  firstDay: string,
  lastDay: string,
  state: "requested" | "approved",
  on = today,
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
    on,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  await owner
    .updateTable("timeOff")
    .set({ state })
    .where("id", "=", result.value.id)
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
  await owner
    .updateTable("workerCopies")
    .set({ startDate: sanne.startDate })
    .where("id", "=", sanne.id)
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

/** The Balance card's list of Requirements for Annual leave. */
const requirements = async () => {
  const balances = within(
    await screen.findByRole("region", { name: "Balances" }),
  );
  await balances.findByText("Annual leave");
  return within(
    balances.getByRole("list", { name: "Annual leave’s Requirements" }),
  );
};

/** The day on the calendar whose label starts with `day`. */
const dayButton = async (day: string) =>
  (await screen.findAllByLabelText(new RegExp(`^${day}:`)))[0]!;

const opened = async () =>
  within(await screen.findByRole("dialog", { name: "Time off" }));

const unbooked = "1 week in one go goes back to not yet booked.";

describe("a Requirement on the Balance card", () => {
  it("reads not yet booked, then booked with its Block, in My time off and Team", async () => {
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      (await requirements()).getByText("1 week in one go: not yet booked"),
    ).not.toHaveClass("text-warning-text");

    // Monday 3 to Friday 7 August, Requested: a week of Working days.
    await asked("2026-08-03", "2026-08-07", "requested");
    cleanup();
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      (await requirements()).getByText("1 week in one go: booked, 3–7 Aug"),
    ).toBeVisible();

    cleanup();
    renderAt(`/team/${sanne.id}/2026`, data, approver);
    expect(
      (await requirements()).getByText("1 week in one go: booked, 3–7 Aug"),
    ).toBeVisible();
  });

  it("reads unmet in amber once its Leave year has ended without it", async () => {
    // Four days of 2025, not a week, asked for then.
    await asked("2025-08-04", "2025-08-07", "approved", "2025-06-16");
    renderAt(`/my-time-off/2025`, data, ownerOf);

    expect(
      (await requirements()).getByText("1 week in one go: unmet"),
    ).toHaveClass("text-warning-text");
  });

  it("is cut down for a Start date in the Leave year, saying so in how the Entitlement is made up", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-07-01" })
      .where("id", "=", sanne.id)
      .execute();
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    expect(
      (await requirements()).getByText("2.5 days in one go: not yet booked"),
    ).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("region", { name: "Balances" })).getByRole(
        "button",
        { name: /Annual leave/ },
      ),
    );
    expect(
      await screen.findByText(
        "The Start date, 1 Jul 2026, leaves 184 of the Leave year’s 365 days, so 1 week in one go is cut down to 2.5 days in one go, rounded down to the nearest half day.",
      ),
    ).toBeVisible();
  });
});

describe("a Requirement and a Waiting period in which nothing is earned", () => {
  beforeAll(() =>
    offered({
      waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
    }),
  );
  afterAll(() => offered());

  it("is cut down to the days after it, on the card, in why, and in what cancelling warns of", async () => {
    // From 1 November 2025, so earning from 1 May 2026: 245 of 365 days.
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2025-11-01" })
      .where("id", "=", sanne.id)
      .execute();
    const { id } = await asked("2026-08-03", "2026-08-05", "approved");
    renderAt(`/my-time-off/2026?timeoff=${id}`, data, ownerOf);

    expect(
      (await opened()).getByText(
        "3 days in one go goes back to not yet booked.",
      ),
    ).toBeVisible();

    cleanup();
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      (await requirements()).getByText("3 days in one go: booked, 3–5 Aug"),
    ).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("region", { name: "Balances" })).getByRole(
        "button",
        { name: /Annual leave/ },
      ),
    );
    expect(
      await screen.findByText(
        "The day after the Waiting period, 1 May 2026, leaves 245 of the Leave year’s 365 days, so 1 week in one go is cut down to 3 days in one go, rounded down to the nearest half day.",
      ),
    ).toBeVisible();
  });
});

describe("booking against a Requirement", () => {
  it("says, neutrally, that the Time off asked for meets it, and still requests it", async () => {
    renderAt(`/my-time-off/2026`, data, ownerOf);

    fireEvent.click(await dayButton("Monday 3 August 2026"));
    fireEvent.click(await dayButton("Friday 7 August 2026"));
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    const meets = form.getByText("Meets 1 week in one go.");
    expect(meets).toHaveClass("text-muted-foreground");
    fireEvent.click(form.getByRole("button", { name: "Request Leave" }));
    expect(
      await screen.findByLabelText(
        "Monday 3 August 2026: Working day, 8 hours, Annual leave (Requested)",
      ),
    ).toBeInTheDocument();
  });

  it("warns, in amber, that cancelling the Time off that meets it puts it back to not yet booked, and still cancels it", async () => {
    const booked = await asked("2026-08-03", "2026-08-07", "approved");
    renderAt(`/my-time-off/2026?timeoff=${booked.id}`, data, ownerOf);

    const dialog = await opened();
    expect(dialog.getByText(unbooked)).toHaveClass("text-warning-text");
    fireEvent.click(dialog.getByRole("button", { name: "Cancel Time off" }));
    fireEvent.click(dialog.getByRole("button", { name: "Cancel it" }));
    expect(
      await screen.findByLabelText(
        "Monday 3 August 2026: Working day, 8 hours",
      ),
    ).toBeInTheDocument();
  });

  it("warns that cutting it short puts it back to not yet booked, and still saves", async () => {
    const booked = await asked("2026-08-03", "2026-08-07", "requested");
    renderAt(`/my-time-off/2026?timeoff=${booked.id}`, data, ownerOf);

    // Cancelling a Requested piece is withdrawing it: warned the same.
    expect((await opened()).getByText(unbooked)).toBeVisible();
    fireEvent.click(
      (await opened()).getByRole("button", { name: "Change dates" }),
    );
    const changing = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    expect(changing.queryByText(unbooked)).toBeNull();
    fireEvent.click(changing.getByLabelText("To midday"));
    expect(changing.getByText(unbooked)).toHaveClass("text-warning-text");
    const save = changing.getByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(
      await (
        await opened()
      ).findByText(/^Changed to 3 Aug 2026 – 7 Aug 2026 \(morning\)/),
    ).toBeVisible();
  });

  it("warns an Approver cancelling it too", async () => {
    const booked = await asked("2026-08-03", "2026-08-07", "approved");
    renderAt(`/team/${sanne.id}/2026?timeoff=${booked.id}`, data, approver);

    expect((await opened()).getByText(unbooked)).toBeVisible();
  });

  it("warns cancelling or changing Time off opened from another Leave year's page too", async () => {
    const booked = await asked("2029-08-06", "2029-08-10", "requested");
    // Goes to 2029's page, whose read holds it.
    renderAt(`/my-time-off/2026?timeoff=${booked.id}`, data, ownerOf);

    expect((await opened()).getByText(unbooked)).toHaveClass(
      "text-warning-text",
    );
    fireEvent.click(
      (await opened()).getByRole("button", { name: "Change dates" }),
    );
    const changing = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    fireEvent.click(changing.getByLabelText("To midday"));
    expect(changing.getByText(unbooked)).toHaveClass("text-warning-text");
  });
});

describe("a total on the Balance card", () => {
  beforeAll(() => offered({ schedulingRules: [twoWeeksInTotal] }));
  afterAll(() => offered());

  it("reads not yet booked, partly booked with both amounts, then booked, in My time off and Team", async () => {
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      (await requirements()).getByText(
        "2 weeks in the Leave year: not yet booked",
      ),
    ).toBeVisible();

    await asked("2026-08-03", "2026-08-07", "requested");
    await asked("2026-09-14", "2026-09-15", "approved");
    cleanup();
    renderAt(`/team/${sanne.id}/2026`, data, approver);
    expect(
      (await requirements()).getByText(
        "2 weeks in the Leave year: 1.4 weeks booked, 0.6 still to book",
      ),
    ).not.toHaveClass("text-warning-text");

    await asked("2026-10-05", "2026-10-07", "approved");
    cleanup();
    renderAt(`/my-time-off/2026`, data, ownerOf);
    expect(
      (await requirements()).getByText("2 weeks in the Leave year: booked"),
    ).toBeVisible();
  });

  it("reads met, or unmet in amber, once its Leave year has ended", async () => {
    await asked("2025-08-04", "2025-08-08", "approved", "2025-06-16");
    renderAt(`/my-time-off/2025`, data, ownerOf);
    expect(
      (await requirements()).getByText("2 weeks in the Leave year: unmet"),
    ).toHaveClass("text-warning-text");

    await asked("2025-10-06", "2025-10-10", "approved", "2025-06-16");
    cleanup();
    renderAt(`/my-time-off/2025`, data, ownerOf);
    expect(
      (await requirements()).getByText("2 weeks in the Leave year: met"),
    ).toBeVisible();
  });

  it("is cut down for a Start date in the Leave year, saying so in how the Entitlement is made up", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2026-07-01" })
      .where("id", "=", sanne.id)
      .execute();
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    expect(
      (await requirements()).getByText(
        "1 week in the Leave year: not yet booked",
      ),
    ).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("region", { name: "Balances" })).getByRole(
        "button",
        { name: /Annual leave/ },
      ),
    );
    expect(
      await screen.findByText(
        "The Start date, 1 Jul 2026, leaves 184 of the Leave year’s 365 days, so 2 weeks in the Leave year is cut down to 1 week in the Leave year, rounded down to the nearest half day.",
      ),
    ).toBeVisible();
  });
});

describe("booking against a total", () => {
  beforeAll(() =>
    offered({ schedulingRules: [aWeekInOneGo, twoWeeksInTotal] }),
  );
  afterAll(() => offered());

  const totalUnbooked =
    "2 weeks in the Leave year goes back to not yet booked.";

  it("says, neutrally, that the Time off asked for meets it, with the Block it meets too, and still requests it", async () => {
    renderAt(`/my-time-off/2026`, data, ownerOf);

    fireEvent.click(await dayButton("Monday 3 August 2026"));
    fireEvent.click(await dayButton("Friday 14 August 2026"));
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    expect(form.getByText("Meets 1 week in one go.")).toBeVisible();
    expect(form.getByText("Meets 2 weeks in the Leave year.")).toHaveClass(
      "text-muted-foreground",
    );
    fireEvent.click(form.getByRole("button", { name: "Request Leave" }));
    expect(
      await screen.findByLabelText(
        "Monday 3 August 2026: Working day, 8 hours, Annual leave (Requested)",
      ),
    ).toBeInTheDocument();
  });

  it("says so to an Approver recording it, once the days booked add up, and nothing before", async () => {
    await asked("2026-07-06", "2026-07-10", "approved");
    renderAt(`/team/${sanne.id}/2026`, data, approver);

    fireEvent.click(await dayButton("Monday 3 August 2026"));
    fireEvent.click(await dayButton("Thursday 6 August 2026"));
    const form = within(await screen.findByRole("form", { name: "Time off" }));
    expect(form.queryByText(/^Meets/)).toBeNull();
    await pickDate(form.getByLabelText("Last day"), "2026-08-07");
    expect(form.getByText("Meets 2 weeks in the Leave year.")).toBeVisible();
    expect(form.getByRole("button", { name: "Record Leave" })).toBeEnabled();
  });

  it("warns, in amber, cancelling or cutting short what it needs, in My time off and Team", async () => {
    await asked("2026-07-06", "2026-07-10", "approved");
    const booked = await asked("2026-08-03", "2026-08-07", "requested");

    renderAt(`/my-time-off/2026?timeoff=${booked.id}`, data, ownerOf);
    const own = await opened();
    // The other week still meets the Requirement of a Block.
    expect(own.queryByText(unbooked)).toBeNull();
    expect(own.getByText(totalUnbooked)).toHaveClass("text-warning-text");
    fireEvent.click(own.getByRole("button", { name: "Change dates" }));
    const changing = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    expect(changing.queryByText(totalUnbooked)).toBeNull();
    fireEvent.click(changing.getByLabelText("To midday"));
    expect(changing.getByText(totalUnbooked)).toHaveClass("text-warning-text");
    const save = changing.getByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(
      await (await opened()).findByText(/^Changed to 3 Aug 2026/),
    ).toBeVisible();
    cleanup();

    const again = await asked("2026-09-07", "2026-09-07", "approved");
    renderAt(`/team/${sanne.id}/2026?timeoff=${again.id}`, data, approver);
    const theirs = await opened();
    expect(theirs.getByText(totalUnbooked)).toHaveClass("text-warning-text");
  });

  it("warns for both Leave years of Time off across them, naming each", async () => {
    // 8 Working days of 2026, after 2 in November, and 10 of 2027.
    await asked("2026-11-02", "2026-11-03", "approved");
    const across = await asked("2026-12-21", "2027-01-15", "approved");
    renderAt(`/my-time-off/2026?timeoff=${across.id}`, data, ownerOf);

    const dialog = await opened();
    for (const end of ["31 Dec 2026", "31 Dec 2027"]) {
      expect(
        dialog.getByText(
          `2 weeks in the Leave year to ${end} goes back to not yet booked.`,
        ),
      ).toBeVisible();
    }
  });
});
