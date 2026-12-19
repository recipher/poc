import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import {
  addAccountPayGroup,
  addOperationsTeamIn,
  addSchedulablePayGroup,
  fundingByOperationsTeam,
  holdCountryYears,
  receiveAccount,
} from "../test/schedules";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests generate and approve Schedules, so they get their own
// database, each in a Country of its own with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Today: Friday 11 December 2026, in Dec 2026. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The Schedules tab's pane. */
const pane = async () =>
  within(await screen.findByRole("region", { name: "Selected pay group" }));

/** Chooses the view `name` of the Schedules tab. */
async function view(name: "List" | "Month" | "Year") {
  const views = (await pane()).getByRole("group", { name: "View" });
  fireEvent.click(within(views).getByRole("button", { name }));
}

/** The Schedules grid's row for the period labelled `label`. */
async function row(label: string) {
  const grid = await (await pane()).findByRole("table", { name: "Schedules" });
  return within(grid)
    .getByText(label, {
      selector: "[data-pay-period] *, [data-pay-period]",
    })
    .closest("tr")!;
}

/** The Month view's day `label`, e.g. `Tue 29 Dec 2026`. */
const day = async (label: string) =>
  (await pane()).findByRole("group", { name: label });

/** Generates Dec 2026 to Jan 2027 for a Pay group in `country`. */
async function scheduled(country: "EE" | "LV" | "MT" | "CY" | "FI" | "DK") {
  const added = await addSchedulablePayGroup(owner, data, country);
  await holdCountryYears(owner, country, {
    2026: { Midwinter: "2026-12-29" },
    2027: {},
  });
  const generated = await data.generateSchedules(
    regularCycleOf(added.payGroupId),
    {
      from: "2026-12-01",
      to: "2027-01-01",
    },
  );
  if (!generated.ok) throw new Error(generated.failure);
  return added;
}

describe("the Schedules tab's views", () => {
  it("shows the List, then the Month calendar, with the approval bar over both", async () => {
    const { payGroupId } = await scheduled("EE");
    renderAt(`/schedules/${payGroupId}`, data);

    expect(await row("Dec 2026")).toBeInTheDocument();
    const views = (await pane()).getByRole("group", { name: "View" });
    expect(within(views).getByRole("button", { name: "List" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await view("Month");
    const shown = await pane();
    expect(
      shown.getByRole("heading", { name: "December 2026" }),
    ).toBeInTheDocument();
    expect(shown.queryByRole("table", { name: "Schedules" })).toBeNull();
    expect(
      shown.getByRole("button", { name: /^Approve 2: 2 new/ }),
    ).toBeInTheDocument();
    // The Payroll provider's Holiday, from the Copy; Funding moved off it.
    const midwinter = await day("Tue 29 Dec 2026");
    expect(within(midwinter).getByText("Midwinter")).toBeInTheDocument();
    expect(
      within(await day("Mon 28 Dec 2026")).getByRole("button", {
        name: "Funding Dec ’26",
      }),
    ).toHaveAttribute("data-tone", "draft");
  });

  it("fades a Draft unchosen in the List", async () => {
    const { payGroupId } = await scheduled("LV");
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      within(await row("Dec 2026")).getByRole("checkbox", {
        name: "Choose Dec 2026",
      }),
    );
    await view("Month");

    expect(
      within(await day("Thu 31 Dec 2026")).getByRole("button", {
        name: "Pay date Dec ’26",
      }),
    ).toHaveAttribute("data-faded");
    expect(
      (await pane()).getByRole("button", { name: /^Approve 1: 1 new/ }),
    ).toBeInTheDocument();
  });

  it("reaches back to the earliest period with a Schedule, its past Drafts not to approve", async () => {
    const { payGroupId } = await scheduled("CY");
    // A month on, Dec's Draft is wholly past.
    vi.setSystemTime(new Date("2027-01-10T12:00:00Z"));
    renderAt(`/schedules/${payGroupId}`, data);

    const december = await row("Dec 2026");
    expect(within(december).queryByRole("checkbox")).toBeNull();
    expect(
      within(await row("Jan 2027")).getByRole("checkbox", {
        name: "Choose Jan 2027",
      }),
    ).toBeChecked();
    expect(
      (await pane()).getByRole("button", { name: /^Approve 1: 1 new/ }),
    ).toBeInTheDocument();

    await view("Month");
    const shown = await pane();
    expect(
      shown.getByRole("heading", { name: "January 2027" }),
    ).toBeInTheDocument();
    fireEvent.click(shown.getByRole("button", { name: "Previous month" }));
    expect(
      shown.getByRole("heading", { name: "December 2026" }),
    ).toBeInTheDocument();
    expect(
      shown.getByRole("button", { name: "Previous month" }),
    ).toBeDisabled();
  });

  it("opens the List on the period of a chip chosen, its versions open", async () => {
    const { payGroupId } = await scheduled("MT");
    const ids = (await data.listSchedules(payGroupId)).flatMap(({ draft }) =>
      draft ? [draft.id] : [],
    );
    const approved = await data.approveSchedules(payGroupId, ids);
    if (!approved.ok) throw new Error(approved.failure);
    renderAt(`/schedules/${payGroupId}`, data);

    await view("Month");
    fireEvent.click(
      within(await day("Thu 31 Dec 2026")).getByRole("button", {
        name: "Pay date Dec ’26",
      }),
    );

    const december = await row("Dec 2026");
    expect(december).toHaveAttribute("data-focused");
    expect(
      within(december).getByRole("button", { name: "Dec 2026" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(await row("Jan 2027")).not.toHaveAttribute("data-focused");
  });

  it("moves the Year calendar a year at a time over its span", async () => {
    const { payGroupId } = await scheduled("FI");
    renderAt(`/schedules/${payGroupId}`, data);

    await view("Year");
    const shown = await pane();
    expect(shown.queryByRole("table", { name: "Schedules" })).toBeNull();
    expect(
      shown.getByRole("button", { name: /^Approve 2: 2 new/ }),
    ).toBeInTheDocument();
    const years = shown.getByRole("group", { name: "Year" });
    expect(
      within(years)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["2026", "2027"]);
    // Dec's Pay date, a Draft; Funding moved off Midwinter to the 28th.
    expect(
      shown.getByRole("button", { name: "Thu 31 Dec 2026" }),
    ).toHaveAttribute("data-mark", "pay-date");
    expect(
      shown.getByRole("button", { name: "Mon 28 Dec 2026" }),
    ).toHaveAttribute("data-mark", "milestone");

    fireEvent.click(within(years).getByRole("button", { name: "2027" }));
    expect(
      within(shown.getByRole("group", { name: "January 2027" })).getByRole(
        "listitem",
      ),
    ).toHaveTextContent("Jan 2027Draft · New");
    // A period with no Schedule yet is listed too.
    expect(
      within(shown.getByRole("group", { name: "February 2027" })).getByRole(
        "listitem",
      ),
    ).toHaveTextContent("Feb 2027No schedule");
  });

  it("opens the List on the period chosen in the Year calendar", async () => {
    const { payGroupId } = await scheduled("DK");
    renderAt(`/schedules/${payGroupId}`, data);

    await view("Year");
    let shown = await pane();
    fireEvent.click(shown.getByRole("button", { name: "2027" }));
    fireEvent.click(
      within(
        within(shown.getByRole("group", { name: "January 2027" })).getByRole(
          "listitem",
        ),
      ).getByRole("button"),
    );

    expect(await row("Jan 2027")).toHaveAttribute("data-focused");
    const views = (await pane()).getByRole("group", { name: "View" });
    expect(within(views).getByRole("button", { name: "List" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // And from a Milestone of the chosen day, Year back on the year it
    // showed.
    await view("Year");
    shown = await pane();
    expect(shown.getByRole("button", { name: "2027" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(shown.getByRole("button", { name: "2026" }));
    fireEvent.click(shown.getByRole("button", { name: "Thu 31 Dec 2026" }));
    fireEvent.click(
      within(shown.getByRole("region", { name: "Chosen day" })).getByRole(
        "button",
        { name: /Pay date · Regular Dec 2026/ },
      ),
    );
    expect(await row("Dec 2026")).toHaveAttribute("data-focused");
  });
});

describe("the calendars' Operations team", () => {
  /**
   * A Pay group in LT operated by a team in IE, keeping Funding: Tue 29
   * Dec 2026 is the team's Holiday, so Dec's Funding moves to Mon 28 Dec.
   * Its ids, and the team's name.
   */
  async function operated() {
    const team = await addOperationsTeamIn(data, "IE");
    const added = await addSchedulablePayGroup(owner, data, "LT", {
      operationsTeamId: team,
    });
    await holdCountryYears(owner, "LT", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "IE", {
      2026: { "Team Day": "2026-12-29" },
      2027: {},
    });
    await fundingByOperationsTeam(data, added.milestoneSetId);
    const generated = await data.generateSchedules(
      regularCycleOf(added.payGroupId),
      {
        from: "2026-12-01",
        to: "2026-12-01",
      },
    );
    if (!generated.ok) throw new Error(generated.failure);
    return { ...added, name: (await data.findOperationsTeam(team))!.name };
  }

  it("shows the team's Holidays among the other Parties', named by the team's name", async () => {
    const { payGroupId, name } = await operated();
    renderAt(`/schedules/${payGroupId}`, data);

    await view("Month");
    const shown = await pane();
    expect(
      within(shown.getByRole("group", { name: "Holidays of" })).getByRole(
        "button",
        { name: new RegExp(`^Operations team${name}`) },
      ),
    ).toHaveAttribute("aria-pressed", "true");
    const teamDay = within(await day("Tue 29 Dec 2026")).getByText("Team Day");
    expect(teamDay.closest("[data-holiday]")).toHaveAttribute("title", name);
    expect(
      within(await day("Mon 28 Dec 2026")).getByRole("button", {
        name: "Funding Dec ’26",
      }),
    ).toBeInTheDocument();

    await view("Year");
    fireEvent.click(
      (await pane()).getByRole("button", { name: "Tue 29 Dec 2026" }),
    );
    expect(
      (await pane()).getByRole("region", { name: "Chosen day" }),
    ).toHaveTextContent(`Team DayOperations team, ${name}`);
  });
});

describe("the calendars' Closures and Worked Holidays", () => {
  /**
   * A Pay group in SK, where Tue 29 Dec 2026 is Midwinter, which its
   * Legal Entity works. The Legal Entity closes on Thu 24 Dec, for
   * Christmas Eve, and its Payroll provider on Tue 22 Dec, unnamed.
   */
  async function closed() {
    const added = await addSchedulablePayGroup(owner, data, "SK");
    await holdCountryYears(owner, "SK", {
      2026: { Midwinter: "2026-12-29" },
      2027: {},
    });
    const legalEntity = {
      party: "legalEntity" as const,
      id: added.legalEntityId,
    };
    await data.addClosure(legalEntity, {
      date: "2026-12-24",
      name: "Christmas Eve",
    });
    await data.addWorkedHoliday(legalEntity, "2026-12-29");
    await owner
      .insertInto("closures")
      .values({
        id: newId(),
        payrollProviderId: added.payrollProviderId,
        date: "2026-12-22",
        name: null,
        createdBy: SYSTEM,
      })
      .execute();
    return added;
  }

  /** The Month view's Holiday or Closure `name` on the day `label`. */
  const holidayOn = async (label: string, name: string) =>
    within(await day(label))
      .getByText(name)
      .closest("[data-holiday]");

  it("shows each Party's Closures beside the Holidays, and no Holiday as a day off for a Party that works it", async () => {
    const { payGroupId } = await closed();
    renderAt(`/schedules/${payGroupId}`, data);

    await view("Month");
    expect(
      await holidayOn("Thu 24 Dec 2026", "Closure, Christmas Eve"),
    ).toHaveAttribute("title", "Legal entity");
    expect(await holidayOn("Tue 22 Dec 2026", "Closure")).toHaveAttribute(
      "title",
      "Payroll provider",
    );
    expect(await holidayOn("Tue 29 Dec 2026", "Midwinter")).toHaveAttribute(
      "title",
      "Payroll provider",
    );
    expect(await day("Tue 29 Dec 2026")).not.toHaveAttribute(
      "data-non-working",
    );
    expect(await day("Thu 24 Dec 2026")).not.toHaveAttribute(
      "data-non-working",
    );
  });

  it("shows an Account's Closures, from its Copy, and no Holiday it works as its day off", async () => {
    const { payGroupId, accountId } = await addAccountPayGroup(
      owner,
      data,
      "ME",
    );
    await holdCountryYears(owner, "ME", {
      2026: { Midwinter: "2026-12-29" },
      2027: {},
    });
    await receiveAccount(owner, {
      id: accountId,
      country: "ME",
      version: 2,
      closures: [{ date: "2026-12-23", name: "Stocktake" }],
      workedHolidays: [{ date: "2026-12-29" }],
    });
    const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    if (!generated.ok) throw new Error(generated.failure);
    renderAt(`/schedules/${payGroupId}`, data);

    await view("Month");
    expect(
      await holidayOn("Wed 23 Dec 2026", "Closure, Stocktake"),
    ).toHaveAttribute("title", "Account");
    expect(await holidayOn("Tue 29 Dec 2026", "Midwinter")).toHaveAttribute(
      "title",
      "Legal entity and Payroll provider",
    );
  });
});
