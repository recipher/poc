import { testDb } from "@poc/db/testing";
import { useNudges } from "@poc/nudge/react-router";
import type { ScheduleMilestone } from "@poc/events";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useRevalidator } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import type { MilestoneState } from "../lib/pay-runs.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  offCycleEvent,
  offCycleRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { memberOf, viewerOf } from "../test/payroll-teams.ts";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const administrator = trackDataOf(db);

const farOff = "2027-06-30";

async function anAccount(name = "Acme") {
  const account = accountRecord({ name });
  await receive(db, accountEvent("Account added", account));
  return account.id;
}

/** A Pay run of `accountId`, its Milestones with no Parties unless given. */
async function aPayRun(
  accountId: string,
  {
    name = "Monthly staff",
    payDate,
    milestones,
    offCycle = false,
    operationsTeamId = null,
  }: {
    name?: string;
    offCycle?: boolean;
    operationsTeamId?: string | null;
    payDate: string;
    milestones: [
      name: string,
      plannedDate: string,
      state?: MilestoneState,
      parties?: string[],
    ][];
  },
) {
  const legalEntity = legalEntityRecord({
    legalName: `${name} Ltd`,
    accountId,
    operationsTeamId,
  });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id, name });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  const offCycleId = testId("R");
  const schedule = scheduleRecord({
    payGroupId: payGroup.id,
    payDate,
    ...(offCycle && {
      offCycleId,
      periodFirstDay: null,
      periodLastDay: null,
    }),
    milestones: milestones.map(
      (
        [milestone, plannedDate, , parties = []],
        position,
      ): ScheduleMilestone => ({
        position,
        name: milestone,
        side: "before",
        plannedDate,
        role: null,
        parties,
      }),
    ),
  });
  await receive(db, scheduleEvent(schedule));
  const id = (await administrator.findScheduledPayRun(schedule.id))!;
  const held = (await administrator.readPayRun(id))!.milestones;
  for (const [position, [, , state]] of milestones.entries()) {
    if (!state) continue;
    await administrator.moveMilestone(id, held[position]!.id, {
      state,
      reason: "Waiting on the bank",
    });
  }
  return { id, payGroupId: payGroup.id, offCycleId, milestones: held };
}

const progressOf = (accountId: string) =>
  renderAt("/pay-runs", { db, grants: viewerOf(accountId) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-15T09:00:00.000Z"));
  vi.mocked(useNudges).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the groups of Progress", () => {
  it.each<
    [string, string, [string, string, MilestoneState?][], heading: string]
  >([
    [
      "Blocked",
      farOff,
      [["Inputs due", farOff, "blocked"]],
      "Needs attention 1",
    ],
    [
      "planned yesterday and still open",
      farOff,
      [["Inputs due", "2027-01-14"]],
      "Needs attention 1",
    ],
    [
      "In progress, however far off",
      farOff,
      [["Inputs due", farOff, "in-progress"]],
      "Under way 1",
    ],
    [
      "planned today",
      farOff,
      [["Inputs due", "2027-01-15"]],
      "Starting soon 1",
    ],
    [
      "with its next Milestone in 14 days",
      farOff,
      [["Inputs due", "2027-01-29"]],
      "Starting soon 1",
    ],
    [
      "with its Pay date in 31 days",
      "2027-02-15",
      [["Inputs due", "2027-02-10"]],
      "Starting soon 1",
    ],
    [
      "Completed, its Pay date 14 days ago",
      "2027-01-01",
      [["Inputs due", "2027-01-01", "completed"]],
      "Completed in the last 14 days 1",
    ],
    [
      "Completed ahead of its Pay date",
      "2027-01-29",
      [["Inputs due", "2027-01-20", "skipped"]],
      "Completed in the last 14 days 1",
    ],
  ])(
    "holds a Pay run %s in one, leaving the empty ones out",
    async (_, payDate, milestones, heading) => {
      const accountId = await anAccount();
      await aPayRun(accountId, { payDate, milestones });
      progressOf(accountId);

      expect(
        (await screen.findAllByRole("heading", { level: 2 })).map(
          ({ textContent }) => textContent,
        ),
      ).toEqual([heading]);
      expect(screen.getByRole("link", { name: "Monthly staff" })).toBeVisible();
      expect(screen.queryByText(/further ahead/)).toBeNull();
    },
  );

  it("only counts a Pay run with its next Milestone in 15 days and its Pay date in 32, linking to the List", async () => {
    const accountId = await anAccount();
    await aPayRun(accountId, {
      payDate: "2027-02-16",
      milestones: [["Inputs due", "2027-01-30"]],
    });
    progressOf(accountId);

    expect(await screen.findByText(/No current Pay runs/)).toBeVisible();
    expect(
      screen.getByText(/1 Pay run is planned further ahead/),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "See the list" })).toHaveAttribute(
      "href",
      "/pay-runs?view=active",
    );
    expect(screen.queryByRole("link", { name: "Monthly staff" })).toBeNull();
  });

  it("leaves out a Pay run Completed whose Pay date was 15 days ago", async () => {
    const accountId = await anAccount();
    await aPayRun(accountId, {
      payDate: "2026-12-31",
      milestones: [["Inputs due", "2026-12-20", "completed"]],
    });
    progressOf(accountId);

    expect(await screen.findByText(/No current Pay runs/)).toBeVisible();
    expect(screen.queryByText(/further ahead/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Monthly staff" })).toBeNull();
  });

  it("leaves out a Cancelled Pay run, Blocked or not", async () => {
    const accountId = await anAccount();
    const { payGroupId, offCycleId } = await aPayRun(accountId, {
      payDate: "2027-01-29",
      offCycle: true,
      milestones: [
        ["Inputs due", "2027-01-10"],
        ["Payroll approved", "2027-01-20", "blocked"],
      ],
    });
    await receive(
      db,
      offCycleEvent(
        "Off-cycle archived",
        offCycleRecord({
          id: offCycleId,
          payGroupId,
          archived: true,
          version: 2,
        }),
      ),
    );
    progressOf(accountId);

    expect(await screen.findByText(/No current Pay runs/)).toBeVisible();
    expect(screen.queryByText(/further ahead/)).toBeNull();
  });

  it("come in order, each by Pay date then Pay group", async () => {
    const accountId = await anAccount();
    const soon = (name: string, payDate: string) =>
      aPayRun(accountId, {
        name,
        payDate,
        milestones: [["Inputs due", "2027-01-20"]],
      });
    await soon("Weekly", "2027-01-29");
    await soon("Fortnightly", "2027-01-29");
    await soon("Quarterly", "2027-01-22");
    await aPayRun(accountId, {
      name: "Directors",
      payDate: farOff,
      milestones: [["Inputs due", farOff, "blocked"]],
    });
    progressOf(accountId);

    const attention = await screen.findByRole("region", {
      name: "Needs attention",
    });
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map(({ textContent }) => textContent),
    ).toEqual(["Needs attention 1", "Starting soon 3"]);
    const titles = (region: HTMLElement) =>
      within(region)
        .getAllByRole("link")
        .map(({ textContent }) => textContent);
    expect(titles(attention)).toEqual(["Directors"]);
    expect(
      titles(screen.getByRole("region", { name: "Starting soon" })),
    ).toEqual(["Quarterly", "Fortnightly", "Weekly"]);
  });
});

const summary = async () =>
  (await screen.findByText(/under way\./)).textContent;

/** What the row of the Pay run titled `name` says, field by field. */
async function rowOf(name = "Monthly staff") {
  const title = await screen.findByRole("link", { name });
  return [...title.closest("li")!.querySelectorAll("[data-field]")].map(
    ({ textContent }) => textContent,
  );
}

describe("the summary of Progress", () => {
  it("counts what needs attention and is under way, with the next Pay date and whose it is", async () => {
    const accountId = await anAccount();
    for (const name of ["Directors", "Weekly"]) {
      await aPayRun(accountId, {
        name,
        payDate: "2027-01-14",
        milestones: [["Inputs due", "2027-01-10"]],
      });
    }
    await aPayRun(accountId, {
      payDate: "2027-03-31",
      milestones: [["Inputs due", "2027-03-20", "in-progress"]],
    });
    // Too far ahead to show, but people are paid from it first.
    await aPayRun(accountId, {
      name: "Quarterly",
      payDate: "2027-03-26",
      milestones: [["Inputs due", "2027-03-20"]],
    });
    progressOf(accountId);

    expect(await summary()).toBe(
      "2 need attention, 1 under way. Next Pay date 26 Mar 2027: Quarterly.",
    );
  });

  it("says when nothing is Blocked or Overdue, and how many Pay groups share the next Pay date", async () => {
    const accountId = await anAccount();
    for (const name of ["Directors", "Weekly"]) {
      await aPayRun(accountId, {
        name,
        payDate: "2027-01-15",
        milestones: [["Inputs due", "2027-01-15"]],
      });
    }
    progressOf(accountId);

    expect(await summary()).toBe(
      "Nothing is Blocked or Overdue, none under way. Next Pay date 15 Jan 2027: 2 Pay groups.",
    );
  });
});

describe("a row of Progress", () => {
  it("shows its Legal Entity, next Milestone and how soon, how many are done, and its Pay date", async () => {
    const accountId = await anAccount();
    await aPayRun(accountId, {
      payDate: "2027-01-29",
      milestones: [
        ["Inputs due", "2027-01-12", "completed"],
        ["Payroll calculated", "2027-01-13", "skipped"],
        ["Pay date", "2027-01-29"],
        ["Payroll approved", "2027-01-18"],
      ],
    });
    progressOf(accountId);

    expect(await rowOf()).toEqual([
      "Monthly staff Ltd",
      "Next: Payroll approved, in 3 days",
      "2 of 4 Milestones done",
      "29 Jan 2027",
      "Pay date in 14 days",
    ]);
  });

  it("marks an Off-cycle, and says what's In progress as happening now", async () => {
    const accountId = await anAccount();
    await aPayRun(accountId, {
      payDate: "2027-01-16",
      offCycle: true,
      milestones: [["Inputs due", "2027-01-15", "in-progress"]],
    });
    progressOf(accountId);

    expect(await rowOf()).toEqual([
      "Monthly staff Ltd · Off-cycle",
      "Now: Inputs due, today",
      "0 of 1 Milestones done",
      "16 Jan 2027",
      "Pay date tomorrow",
    ]);
  });

  it("names its Account to a User who sees several", async () => {
    const acme = await anAccount("Acme");
    const cobalt = await anAccount("Cobalt");
    for (const [accountId, name] of [
      [acme, "Acme staff"],
      [cobalt, "Cobalt staff"],
    ] as const) {
      await aPayRun(accountId, {
        name,
        payDate: "2027-01-29",
        milestones: [["Inputs due", "2027-01-20"]],
      });
    }
    renderAt("/pay-runs", { db, grants: viewerOf(acme, cobalt) });

    expect((await rowOf("Acme staff"))[0]).toBe("Acme · Acme staff Ltd");
    expect((await rowOf("Cobalt staff"))[0]).toBe("Cobalt · Cobalt staff Ltd");
  });

  it.each<[string, [string, string, MilestoneState?][], trouble: string]>([
    [
      "its Blocked Milestone",
      [
        ["Inputs due", "2027-01-18"],
        ["Payroll approved", "2027-01-20", "blocked"],
      ],
      "Payroll approved is Blocked",
    ],
    [
      "its Blocked Milestone, before one Overdue",
      [
        ["Inputs due", "2027-01-12"],
        ["Payroll approved", "2027-01-20", "blocked"],
      ],
      "Payroll approved is Blocked, and 1 other Overdue",
    ],
    [
      "its Blocked Milestone, and how many others are Overdue",
      [
        ["Inputs due", "2027-01-10", "completed"],
        ["Payroll approved", "2027-01-11"],
        ["Funds sent", "2027-01-12", "blocked"],
        ["Payslips sent", "2027-01-13", "blocked"],
        ["Pay date", "2027-01-15"],
      ],
      "Funds sent is Blocked, and 2 others Overdue",
    ],
    [
      "its Blocked Milestone alone when only that is Overdue",
      [
        ["Inputs due", "2027-01-12", "blocked"],
        ["Payroll approved", "2027-01-20"],
      ],
      "Inputs due is Blocked",
    ],
    [
      "its Milestone a day Overdue",
      [["Inputs due", "2027-01-14", "in-progress"]],
      "Inputs due is 1 day Overdue",
    ],
    [
      "its first Overdue Milestone and how many more are",
      [
        ["Inputs due", "2027-01-10"],
        ["Payroll approved", "2027-01-12"],
        ["Funds sent", "2027-01-14"],
        ["Pay date", "2027-01-15"],
      ],
      "Inputs due is 5 days Overdue, and 2 more",
    ],
  ])("in trouble, names %s", async (_, milestones, trouble) => {
    const accountId = await anAccount();
    await aPayRun(accountId, { payDate: "2027-01-29", milestones });
    progressOf(accountId);

    expect((await rowOf())[1]).toBe(trouble);
  });

  it("expands to every Milestone with its planned date and state, but no reason, even to who manages it", async () => {
    const accountId = await anAccount();
    const team = testId("T");
    await aPayRun(accountId, {
      payDate: "2027-01-29",
      operationsTeamId: team,
      milestones: [
        ["Inputs due", "2027-01-12"],
        ["Payroll approved", "2027-01-20", "blocked"],
        ["Pay date", "2027-01-29"],
      ],
    });
    renderAt("/pay-runs", { db, grants: memberOf(team) });

    const name = "Milestones of Monthly staff, Pay date 29 Jan 2027";
    const expand = await screen.findByRole("button", { name });
    expect(expand).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list", { name })).toBeNull();
    fireEvent.click(expand);

    expect(expand).toHaveAttribute("aria-expanded", "true");
    expect(
      within(screen.getByRole("list", { name }))
        .getAllByRole("listitem")
        .map((item) =>
          [...item.querySelectorAll("[data-field]")].map(
            ({ textContent }) => textContent,
          ),
        ),
    ).toEqual([
      ["Inputs due", "12 Jan 2027", "Pending, Overdue"],
      ["Payroll approved", "20 Jan 2027", "Blocked"],
      ["Pay date", "29 Jan 2027", "Pending"],
    ]);
    expect(document.body).not.toHaveTextContent("Waiting on the bank");

    fireEvent.click(expand);
    expect(screen.queryByRole("list", { name })).toBeNull();
  });
});

describe("the Parties of Progress", () => {
  it("shows a row's next Milestone's, and every Milestone's once expanded, leaving out any Track doesn't know", async () => {
    const team = operationsTeamRecord({ name: "North" });
    await receive(db, operationsTeamEvent("Operations team added", team));
    const accountId = await anAccount();
    await aPayRun(accountId, {
      payDate: "2027-01-29",
      operationsTeamId: team.id,
      milestones: [
        ["Inputs due", "2027-01-12", "completed", ["account"]],
        [
          "Payroll approved",
          "2027-01-20",
          undefined,
          ["operationsTeam", "payrollProvider", "bank", "account"],
        ],
        ["Pay date", "2027-01-29", undefined, ["legalEntity"]],
        ["Close", "2027-01-30"],
      ],
    });
    progressOf(accountId);

    expect(await rowOf()).toContain("Parties: Acme, Payroll provider, North");
    expect(screen.getAllByText(/Parties:/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^Milestones of/ }));

    expect(
      within(screen.getByRole("list", { name: /^Milestones of/ }))
        .getAllByRole("listitem")
        .map(
          (item) =>
            [...item.querySelectorAll("[data-field]")]
              .map(({ textContent }) => textContent)
              .find((text) => text.startsWith("Parties")) ?? null,
        ),
    ).toEqual([
      "Parties: Acme",
      "Parties: Acme, Payroll provider, North",
      "Parties: Monthly staff Ltd",
      null,
    ]);
    expect(document.body).not.toHaveTextContent(/waiting on|bank/i);
  });

  it("shows a Blocked row's Blocked Milestone's, not the next one's", async () => {
    const accountId = await anAccount();
    await aPayRun(accountId, {
      payDate: "2027-01-29",
      milestones: [
        ["Inputs due", "2027-01-12", undefined, ["account"]],
        ["Payroll approved", "2027-01-20", "blocked", ["payrollProvider"]],
      ],
    });
    progressOf(accountId);

    const row = await rowOf();
    expect(row).toContain("Payroll approved is Blocked, and 1 other Overdue");
    expect(row).toContain("Parties: Payroll provider");
    expect(screen.getAllByText(/Parties:/)).toHaveLength(1);
  });

  it("shows none on a Blocked row whose Blocked Milestone's aren't known", async () => {
    const accountId = await anAccount();
    const { id } = await aPayRun(accountId, {
      payDate: "2027-01-29",
      milestones: [
        ["Inputs due", "2027-01-18", undefined, ["account"]],
        ["Payroll approved", "2027-01-20", "blocked", ["payrollProvider"]],
      ],
    });
    // As a Milestone Track held before it kept Parties.
    await db
      .updateTable("payRunMilestones")
      .set({ parties: null })
      .where("payRunId", "=", id)
      .where("name", "=", "Payroll approved")
      .execute();
    progressOf(accountId);

    expect(await rowOf()).toContain("Payroll approved is Blocked");
    expect(screen.queryByText(/Parties:/)).toBeNull();
  });

  it("says nothing of them where none are known", async () => {
    const accountId = await anAccount();
    const { id } = await aPayRun(accountId, {
      payDate: "2027-01-29",
      milestones: [
        ["Inputs due", "2027-01-20", undefined, ["account"]],
        ["Pay date", "2027-01-29"],
      ],
    });
    // As a Milestone Track held before it kept Parties.
    await db
      .updateTable("payRunMilestones")
      .set({ parties: null })
      .where("payRunId", "=", id)
      .where("name", "=", "Inputs due")
      .execute();
    progressOf(accountId);

    fireEvent.click(
      await screen.findByRole("button", { name: /^Milestones of/ }),
    );
    expect(screen.queryByText(/Parties:/)).toBeNull();
  });
});

describe("going to and from Progress", () => {
  const near = {
    payDate: "2027-01-29",
    milestones: [["Inputs due", "2027-01-20"]] as [string, string][],
  };

  it("switches from the List to Progress and back", async () => {
    const accountId = await anAccount();
    await aPayRun(accountId, near);
    renderAt("/pay-runs?view=active", { db, grants: viewerOf(accountId) });

    const shown = async () =>
      within(
        await screen.findByRole("group", { name: "Show Pay runs as" }),
      ).getByRole("link", { current: "page" }).textContent;
    expect(await shown()).toBe("List");
    fireEvent.click(screen.getByRole("link", { name: "Progress" }));
    expect(
      await screen.findByRole("region", { name: "Starting soon" }),
    ).toBeVisible();
    expect(await shown()).toBe("Progress");
    fireEvent.click(screen.getByRole("link", { name: "List" }));
    expect(await screen.findByRole("list", { name: "Pay runs" })).toBeVisible();
    expect(location()).toBe("/pay-runs?view=active");
  });

  it("opens a Pay run by its title, beside the List, and comes back", async () => {
    const accountId = await anAccount();
    const { id } = await aPayRun(accountId, near);
    progressOf(accountId);

    fireEvent.click(await screen.findByRole("link", { name: "Monthly staff" }));
    expect(
      await screen.findByRole("table", { name: "Milestones" }),
    ).toBeVisible();
    expect(location()).toBe(`/pay-runs/${id}`);
    expect(screen.getByRole("list", { name: "Pay runs" })).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Back to progress" }));
    expect(
      await screen.findByRole("region", { name: "Starting soon" }),
    ).toBeVisible();
    expect(location()).toBe("/pay-runs");
  });

  it("follows a Milestone moved elsewhere on a Nudge about any Pay run, keeping its row open", async () => {
    const accountId = await anAccount();
    const { id, milestones } = await aPayRun(accountId, near);
    let revalidate = () => {};
    vi.mocked(useNudges).mockImplementation(() => {
      const revalidator = useRevalidator();
      revalidate = () => void revalidator.revalidate();
    });
    progressOf(accountId);

    fireEvent.click(
      await screen.findByRole("button", { name: /^Milestones of/ }),
    );
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["pay-run"] });
    await administrator.moveMilestone(id, milestones[0]!.id, {
      state: "in-progress",
    });
    revalidate();

    const underWay = await screen.findByRole("region", { name: "Under way" });
    await waitFor(() =>
      expect(within(underWay).getByText("In progress")).toBeVisible(),
    );
  });
});

const headings = () =>
  screen
    .queryAllByRole("heading", { level: 2 })
    .map(({ textContent }) => textContent);

const titles = () =>
  screen
    .queryAllByRole("region")
    .flatMap((region) => within(region).getAllByRole("link"))
    .map(({ textContent }) => textContent);

async function pick(filter: string, option: string) {
  fireEvent.keyDown(await screen.findByRole("combobox", { name: filter }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

function searchFor(text: string) {
  const box = screen.getByRole("searchbox", { name: "Search Pay runs" });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.submit(screen.getByRole("search"));
}

/**
 * Two Accounts, each with its own Payroll team: Acme's Pay runs need
 * attention, are under way and are planned further ahead, and Cobalt's
 * needs attention.
 */
async function twoAccounts() {
  async function aTeam(name: string) {
    const team = operationsTeamRecord({ name });
    await receive(db, operationsTeamEvent("Operations team added", team));
    return team.id;
  }
  const acme = await anAccount("Acme");
  const cobalt = await anAccount("Cobalt");
  const north = await aTeam("North");
  const south = await aTeam("South");
  await aPayRun(acme, {
    name: "Acme weekly",
    operationsTeamId: north,
    payDate: "2027-01-20",
    milestones: [["Inputs due", "2027-01-14"]],
  });
  await aPayRun(acme, {
    name: "Acme monthly",
    operationsTeamId: north,
    payDate: "2027-01-29",
    milestones: [["Inputs due", "2027-01-20", "in-progress"]],
  });
  await aPayRun(acme, {
    name: "Acme directors",
    operationsTeamId: north,
    payDate: farOff,
    milestones: [["Inputs due", farOff]],
  });
  await aPayRun(cobalt, {
    name: "Cobalt crew",
    operationsTeamId: south,
    payDate: "2027-01-18",
    milestones: [["Inputs due", "2027-01-13"]],
  });
  return { acme, cobalt, north, south, grants: viewerOf(acme, cobalt) };
}

describe("searching and filtering Progress", () => {
  it.each([
    ["Pay group", "acme WEEK", "Acme weekly"],
    ["Legal Entity", "crew ltd", "Cobalt crew"],
  ])("searches by %s", async (_, text, found) => {
    const { grants } = await twoAccounts();
    renderAt("/pay-runs", { db, grants });
    await screen.findByRole("region", { name: "Under way" });

    searchFor(text);

    await waitFor(() => expect(titles()).toEqual([found]));
    expect(location()).toBe(`/pay-runs?${new URLSearchParams({ q: text })}`);
  });

  it("narrows it to an Account, with its summary, group counts and later count, still naming each row's Account", async () => {
    const { acme, grants } = await twoAccounts();
    renderAt("/pay-runs", { db, grants });
    await screen.findByRole("region", { name: "Under way" });
    expect(headings()).toEqual(["Needs attention 2", "Under way 1"]);

    await pick("Account", "Acme");

    await waitFor(() =>
      expect(titles()).toEqual(["Acme weekly", "Acme monthly"]),
    );
    expect(location()).toBe(`/pay-runs?account=${acme}`);
    expect(headings()).toEqual(["Needs attention 1", "Under way 1"]);
    expect(await summary()).toBe(
      "1 needs attention, 1 under way. Next Pay date 20 Jan 2027: Acme weekly.",
    );
    expect(
      screen.getByText(/1 Pay run is planned further ahead/),
    ).toBeVisible();
    expect((await rowOf("Acme weekly"))[0]).toBe("Acme · Acme weekly Ltd");

    await pick("Account", "Account: All");
    await waitFor(() => expect(titles()).toHaveLength(3));
  });

  it("narrows it to a Payroll team, and keeps that when switching view", async () => {
    const { south, grants } = await twoAccounts();
    renderAt("/pay-runs?q=c", { db, grants });

    await pick("Payroll team", "South");

    await waitFor(() => expect(titles()).toEqual(["Cobalt crew"]));
    fireEvent.click(screen.getByRole("link", { name: "List" }));
    const list = await screen.findByRole("list", { name: "Pay runs" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(location()).toBe(
      `/pay-runs?q=c&operations-team=${south}&view=active`,
    );
    fireEvent.click(screen.getByRole("link", { name: "Progress" }));
    await waitFor(() => expect(titles()).toEqual(["Cobalt crew"]));
    expect(
      screen.getByRole("searchbox", { name: "Search Pay runs" }),
    ).toHaveValue("c");
    expect(
      screen.getByRole("combobox", { name: "Payroll team" }),
    ).toHaveTextContent("South");
  });

  it("offers no filter with only one choice", async () => {
    const { acme } = await twoAccounts();
    progressOf(acme);

    expect(await screen.findByRole("searchbox")).toBeVisible();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("says when nothing matches, and clears the filters", async () => {
    const { acme, grants } = await twoAccounts();
    renderAt(`/pay-runs?q=nobody&account=${acme}`, {
      db,
      grants,
    });

    expect(await screen.findByText(/No current Pay runs match/)).toBeVisible();
    expect(screen.queryByText(/further ahead/)).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Clear filters" }));

    await waitFor(() => expect(titles()).toHaveLength(3));
    expect(location()).toBe("/pay-runs");
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });
});

describe("the pages of Progress", () => {
  /** 12 Overdue Pay runs, 01 to 12, and one starting soon. */
  async function thirteen() {
    const accountId = await anAccount();
    const day = (index: number) => String(index).padStart(2, "0");
    let last = { id: "" };
    for (let index = 1; index <= 12; index += 1) {
      last = await aPayRun(accountId, {
        name: `Crew ${day(index)}`,
        payDate: `2027-02-${day(index)}`,
        milestones: [["Inputs due", "2027-01-14"]],
      });
    }
    await aPayRun(accountId, {
      name: "Staff",
      payDate: "2027-01-29",
      milestones: [["Inputs due", "2027-01-20"]],
    });
    return { accountId, twelfth: last.id };
  }

  const pageShown = async (text: string) =>
    expect(await screen.findByText(text)).toBeVisible();

  it("run across the groups, a group that crosses them repeating its heading, with every page in the counts", async () => {
    const { accountId } = await thirteen();
    progressOf(accountId);

    await pageShown("1 to 10 of 13");
    const said = await summary();
    expect(said).toContain("12 need attention");
    expect(headings()).toEqual(["Needs attention 12"]);
    expect(titles()).toHaveLength(10);

    fireEvent.click(screen.getByRole("link", { name: "Next page" }));
    await pageShown("11 to 13 of 13");
    expect(headings()).toEqual(["Needs attention 12", "Starting soon 1"]);
    expect(titles()).toEqual(["Crew 11", "Crew 12", "Staff"]);
    expect(await summary()).toBe(said);
  });

  it("go back to the first on a search, and on changing view", async () => {
    const { accountId } = await thirteen();
    progressOf(accountId);
    const turn = async (shown: string) => {
      fireEvent.click(await screen.findByRole("link", { name: "Next page" }));
      await pageShown(shown);
    };

    await turn("11 to 13 of 13");
    searchFor("crew");
    await waitFor(() => expect(titles()).toHaveLength(10));
    await pageShown("1 to 10 of 12");
    expect(location()).toBe("/pay-runs?q=crew");

    await turn("11 to 12 of 12");
    fireEvent.click(screen.getByRole("link", { name: "List" }));
    await screen.findByRole("list", { name: "Pay runs" });
    await pageShown("1 to 10 of 12");
    await turn("11 to 12 of 12");
    fireEvent.click(screen.getByRole("link", { name: "Progress" }));
    await screen.findByRole("region", { name: "Needs attention" });
    await pageShown("1 to 10 of 12");
  });

  it("are kept with the search when coming back from a Pay run, whose List has pages of its own", async () => {
    const { accountId, twelfth } = await thirteen();
    renderAt("/pay-runs?q=crew", {
      db,
      grants: viewerOf(accountId),
    });
    fireEvent.click(await screen.findByRole("link", { name: "Next page" }));
    fireEvent.click(await screen.findByRole("link", { name: "Crew 12" }));

    await screen.findByRole("list", { name: "Pay runs" });
    expect(location()).toMatch(`/pay-runs/${twelfth}?`);
    await pageShown("1 to 10 of 12");
    fireEvent.click(screen.getByRole("link", { name: "Next page" }));
    await pageShown("11 to 12 of 12");
    fireEvent.click(screen.getByRole("link", { name: "Previous page" }));
    await pageShown("1 to 10 of 12");

    fireEvent.click(screen.getByRole("link", { name: "Back to progress" }));
    await waitFor(() => expect(titles()).toEqual(["Crew 11", "Crew 12"]));
    await pageShown("11 to 12 of 12");
    expect(screen.getByRole("searchbox")).toHaveValue("crew");
  });

  it("go back to the first when the List beside a Pay run is searched", async () => {
    const { accountId } = await thirteen();
    progressOf(accountId);
    fireEvent.click(await screen.findByRole("link", { name: "Next page" }));
    fireEvent.click(await screen.findByRole("link", { name: "Crew 12" }));
    await screen.findByRole("list", { name: "Pay runs" });

    searchFor("crew");
    await waitFor(() => expect(location()).toMatch("q=crew"));
    fireEvent.click(screen.getByRole("link", { name: "Back to progress" }));

    await screen.findByRole("region", { name: "Needs attention" });
    await pageShown("1 to 10 of 12");
  });
});

const accountPartyFilter = (count: number) => ({
  name: `Account is a Party to the next Milestone (${count})`,
});

describe("the Account as a Party filter of Progress", () => {
  const involved = "/pay-runs?account-party=yes";

  /**
   * Acme's 11 Overdue Pay runs, Crew 01 to 11, and Staff, starting soon,
   * have the Account as a Party next. Overdue Bank, under way Provider and
   * Completed Done don't, though each has it on another Milestone.
   */
  async function fifteen() {
    const accountId = await anAccount();
    const payRun = (
      name: string,
      payDate: string,
      ...milestones: Parameters<typeof aPayRun>[1]["milestones"]
    ) => aPayRun(accountId, { name, payDate, milestones });
    for (let index = 1; index <= 11; index += 1) {
      const day = String(index).padStart(2, "0");
      await payRun(`Crew ${day}`, `2027-02-${day}`, [
        "Inputs due",
        "2027-01-14",
        undefined,
        ["account"],
      ]);
    }
    await payRun("Staff", "2027-01-29", [
      "Payroll approved",
      "2027-01-20",
      undefined,
      ["legalEntity", "account"],
    ]);
    await payRun(
      "Bank",
      "2027-01-29",
      ["Inputs due", "2027-01-14", undefined, ["legalEntity"]],
      ["Payroll approved", "2027-01-20", undefined, ["account"]],
    );
    await payRun(
      "Provider",
      "2027-01-29",
      ["Inputs due", "2027-01-12", "completed", ["account"]],
      ["Payroll approved", "2027-01-20", "in-progress", ["payrollProvider"]],
    );
    await payRun("Done", "2027-01-08", [
      "Inputs due",
      "2027-01-05",
      "completed",
      ["account"],
    ]);
    return accountId;
  }

  it("narrows the rows, group counts and pages, but not the summary or its own count", async () => {
    const accountId = await fifteen();
    progressOf(accountId);
    const filter = await screen.findByRole("checkbox", accountPartyFilter(12));
    expect(filter).not.toBeChecked();
    expect(headings()).toEqual(["Needs attention 12"]);
    const said = await summary();
    expect(said).toContain("12 need attention, 1 under way.");
    fireEvent.click(screen.getByRole("link", { name: "Next page" }));
    await screen.findByText("11 to 15 of 15");

    fireEvent.click(filter);

    await waitFor(() => expect(headings()).toEqual(["Needs attention 11"]));
    expect(location()).toBe(involved);
    expect(screen.getByText("1 to 10 of 12")).toBeVisible();
    expect(titles()).not.toContain("Bank");
    expect(await summary()).toBe(said);
    expect(screen.getByRole("checkbox", accountPartyFilter(12))).toBeChecked();

    fireEvent.click(screen.getByRole("link", { name: "Next page" }));
    await screen.findByText("11 to 12 of 12");
    expect(headings()).toEqual(["Needs attention 11", "Starting soon 1"]);
    expect(titles()).toEqual(["Crew 11", "Staff"]);

    fireEvent.click(screen.getByRole("checkbox", accountPartyFilter(12)));
    await waitFor(() => expect(headings()).toEqual(["Needs attention 12"]));
    expect(location()).toBe("/pay-runs");
  });

  it("counts what matches the search, Account and Payroll team, which keep it", async () => {
    const teams = [testId("T"), testId("T")];
    const accounts = [await anAccount("Acme"), await anAccount("Cobalt")];
    for (const [name, account, team] of [
      ["Acme crew", 0, 0],
      ["Acme staff", 0, 1],
      ["Cobalt crew", 1, 1],
    ] as const) {
      await aPayRun(accounts[account]!, {
        name,
        operationsTeamId: teams[team]!,
        payDate: "2027-01-29",
        milestones: [["Inputs due", "2027-01-20", undefined, ["account"]]],
      });
    }
    renderAt(involved, { db, grants: viewerOf(...accounts) });
    await screen.findByRole("checkbox", accountPartyFilter(3));

    await pick("Account", "Acme");
    expect(
      await screen.findByRole("checkbox", accountPartyFilter(2)),
    ).toBeChecked();
    searchFor("crew");
    expect(
      await screen.findByRole("checkbox", accountPartyFilter(1)),
    ).toBeChecked();
    expect(titles()).toEqual(["Acme crew"]);

    cleanup();
    renderAt(`${involved}&operations-team=${teams[1]!}`, {
      db,
      grants: viewerOf(...accounts),
    });
    await screen.findByRole("checkbox", accountPartyFilter(2));
    expect(titles()).toEqual(["Acme staff", "Cobalt crew"]);
  });

  it("is kept, with its page, when coming back from a Pay run, and dropped on the List", async () => {
    const accountId = await fifteen();
    renderAt(`${involved}&progress-page=2`, {
      db,
      grants: viewerOf(accountId),
    });

    fireEvent.click(await screen.findByRole("link", { name: "Crew 11" }));
    fireEvent.click(
      await screen.findByRole("link", { name: "Back to progress" }),
    );
    await waitFor(() => expect(titles()).toEqual(["Crew 11", "Staff"]));
    expect(location()).toBe(`${involved}&progress-page=2`);

    fireEvent.click(screen.getByRole("link", { name: "List" }));
    await screen.findByRole("list", { name: "Pay runs" });
    expect(location()).toBe("/pay-runs?view=active");
  });

  /** A current Pay run and a later one, neither with the Account counted. */
  async function noneInvolved(operationsTeamId?: string) {
    const accountId = await anAccount();
    await aPayRun(accountId, {
      name: "Provider",
      operationsTeamId,
      payDate: "2027-01-29",
      milestones: [
        ["Inputs due", "2027-01-20", undefined, ["payrollProvider"]],
        ["Payroll approved", "2027-01-22", undefined, ["account"]],
      ],
    });
    // Too far ahead to be current.
    await aPayRun(accountId, {
      name: "Later",
      payDate: farOff,
      milestones: [["Inputs due", farOff, undefined, ["account"]]],
    });
    return accountId;
  }

  it("is left out when the Account is a Party to no current Pay run's next Milestone", async () => {
    progressOf(await noneInvolved());

    await waitFor(() => expect(titles()).toEqual(["Provider"]));
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("stays while ticked with none to count, so it can be unticked with the other filters kept", async () => {
    const team = testId("T");
    const accountId = await noneInvolved(team);
    const others = `account=${accountId}&operations-team=${team}&q=prov`;
    renderAt(`${involved}&${others}`, { db, grants: viewerOf(accountId) });

    const filter = await screen.findByRole("checkbox", accountPartyFilter(0));
    expect(filter).toBeChecked();
    expect(screen.getByText(/No current Pay runs match/)).toBeVisible();
    expect(await summary()).toContain("Nothing is Blocked or Overdue");

    fireEvent.click(filter);
    await waitFor(() => expect(titles()).toEqual(["Provider"]));
    expect(location()).toBe(`/pay-runs?${others}`);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("stays while ticked when nothing matches the search", async () => {
    const accountId = await noneInvolved();
    renderAt(`${involved}&q=nobody`, { db, grants: viewerOf(accountId) });

    const filter = await screen.findByRole("checkbox", accountPartyFilter(0));
    expect(filter).toBeChecked();

    fireEvent.click(filter);
    await waitFor(() => expect(screen.queryByRole("checkbox")).toBeNull());
    expect(location()).toBe("/pay-runs?q=nobody");
    expect(screen.getByText(/No current Pay runs match/)).toBeVisible();
  });

  it("is cleared with the other filters", async () => {
    const accountId = await noneInvolved();
    renderAt(`${involved}&q=prov`, { db, grants: viewerOf(accountId) });

    fireEvent.click(await screen.findByRole("link", { name: "Clear filters" }));
    await waitFor(() => expect(titles()).toEqual(["Provider"]));
    expect(location()).toBe("/pay-runs");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("who sees what in Progress", () => {
  it("shows a User who sees no Pay run no Pay runs to track yet", async () => {
    await aPayRun(await anAccount("Someone else"), {
      payDate: "2027-01-29",
      milestones: [["Inputs due", "2027-01-20"]],
    });
    progressOf(await anAccount());

    expect(await screen.findByText("No Pay runs to track yet.")).toBeVisible();
    expect(screen.queryByText(/further ahead/)).toBeNull();
  });

  it("shows a User only the Pay runs they may see", async () => {
    const accountId = await anAccount();
    for (const [of, name] of [
      [accountId, "Ours"],
      [await anAccount("Someone else"), "Theirs"],
    ] as const) {
      await aPayRun(of, {
        name,
        payDate: "2027-01-29",
        milestones: [["Inputs due", "2027-01-20"]],
      });
    }
    progressOf(accountId);

    expect(await screen.findByRole("link", { name: "Ours" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Theirs" })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Starting soon 1" }),
    ).toBeVisible();
  });

  it("refuses with a Retry when FGA doesn't answer, never an empty page", async () => {
    renderAt("/pay-runs", { db, unavailable: true });

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeVisible();
    expect(screen.queryByText("No Pay runs to track yet.")).toBeNull();
  });
});
