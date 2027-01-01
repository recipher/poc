import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useNudges } from "@poc/nudge/react-router";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { insertYearlyAddition } from "../data/yearly-additions.server";
import { dialogClosed } from "../test/dialog";
import { expectNoToast, findToast } from "../test/toasts";
import { location, renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { pickDate } from "@poc/ui/testing";
import { expiryDateOf } from "../lib/carry-overs";
import { doesNotCount, noCarryOver } from "../lib/policies";
import { worker } from "../test/worker.ts";
import { reading } from "../test/said";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const policies = createPoliciesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const timeOff = createTimeOffData(
  db,
  {
    id: "auth0|sanne",
    name: "Sanne Visser",
    email: "sannevisser@recipher.co.uk",
  },
  memoryPublisher(),
);

const acme = seededAccount("Acme Construction");
const sanne = worker("Sanne Visser");
/** Recipher B.V., in the Netherlands, and its Monthly Pay group. */
const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";
const recipherBvMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG003";
const kenji = worker("Kenji Watanabe");
const luka = seededWorkers.find(
  (worker) =>
    worker.country === "GB" &&
    !["Sanne Visser", "Tendai Moyo"].includes(worker.name),
)!;
const tendaiUser = {
  id: "auth0|tendai",
  name: "Tendai Moyo",
  email: "tendai@example.com",
};

const ownerOf = (worker: { id: string; email: string }) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
});

/** The months the page shows, by their headings. */
const months = async () => {
  await screen.findByRole("heading", { name: "Time", level: 1 });
  return screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent)
    .filter((text) => /\d{4}$/.test(text ?? ""));
};

const calendarYear = (year: number) =>
  [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ].map((month) => `${month} ${year}`);

let annual: { id: string };

beforeAll(async () => {
  // Annual leave needs approval and can't be backdated; Sickness needs
  // none and is backdated without limit.
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, family, settings] of [
    [
      "Annual leave",
      "leave",
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
    ],
    [
      "Sickness",
      "absence",
      {
        approval: false,
        backdating: "unlimited",
        counting: doesNotCount,
      },
    ],
  ] as const) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings, setUpDay);
    if (name === "Annual leave") annual = added.value;
  }
  // Japan's Leave year starts on 1 April. Sanne is paid by Recipher B.V.,
  // which closes for Christmas Eve and works Liberation Day; her Account,
  // Acme, closes on the 29th, which counts for nothing (ADR 0082).
  const japan = await policies.addPolicy({
    country: "JP",
    region: null,
    accountId: null,
  });
  if (!japan.ok) throw new Error("Japan's Policy wasn't added");
  await policies.setLeaveYear(japan.value.id, { day: 1, month: 4 });
  await owner
    .updateTable("workerCopies")
    .set({ payGroupId: recipherBvMonthly })
    .where("id", "=", sanne.id)
    .execute();
  await owner
    .updateTable("legalEntityCopies")
    .set({
      closures: JSON.stringify([
        { date: "2026-12-24", name: "Christmas shutdown" },
      ]),
      workedHolidays: JSON.stringify(["2026-05-05"]),
    })
    .where("id", "=", recipherBv)
    .execute();
  await owner
    .updateTable("accountCopies")
    .set({
      closures: JSON.stringify([{ date: "2026-12-29", name: "Acme shutdown" }]),
    })
    .where("id", "=", acme)
    .execute();
});

describe("/my-time-off", () => {
  it("shows the Leave year today falls in", async () => {
    renderAt("/my-time-off", data, { ...ownerOf(sanne), today: "2026-06-15" });

    expect(await months()).toEqual(calendarYear(2026));
    expect(
      screen.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
    ).toBeVisible();
  });

  it("follows the Leave year the Worker's Effective Policy starts", async () => {
    renderAt("/my-time-off", data, { ...ownerOf(kenji), today: "2026-02-01" });

    expect(await months()).toEqual([
      ...calendarYear(2025).slice(3),
      ...calendarYear(2026).slice(0, 3),
    ]);
    expect(
      screen.getByText("Leave year 1 Apr 2025 – 31 Mar 2026"),
    ).toBeVisible();
  });

  it("says beside the Leave year that it goes by their Start date, only where their Policy does, and Team that theirs does", async () => {
    const vietnam = await policies.addPolicy({
      country: "VN",
      region: null,
      accountId: null,
    });
    if (!vietnam.ok) throw new Error("Vietnam's Policy wasn't added");
    await policies.setLeaveYear(vietnam.value.id, {
      from: "startDate",
      months: 0,
    });
    const worker = seededWorkers.find(({ country }) => country === "VN")!;
    await owner
      .updateTable("workerCopies")
      .set({ startDate: "2024-01-15" })
      .where("id", "=", worker.id)
      .execute();
    const shown = () =>
      within(screen.getByRole("main")).getByRole("navigation", {
        name: "Leave years",
      });

    renderAt("/my-time-off", data, {
      ...ownerOf(worker),
      today: "2026-06-15",
    });
    await months();
    expect(shown()).toHaveTextContent("15 Jan 2026 – 14 Jan 2027");
    expect(
      screen.getByText("Your Leave year goes by your Start date, 15 Jan 2024"),
    ).toBeVisible();
    cleanup();

    renderAt(`/team/${worker.id}`, data, {
      email: "alice@example.com",
      policies,
      timeOff: ownerOf(worker).timeOff,
      today: "2026-06-15",
    });
    expect(
      await screen.findByText(
        "Their Leave year goes by their Start date, 15 Jan 2024",
      ),
    ).toBeVisible();
    cleanup();

    renderAt("/my-time-off", data, { ...ownerOf(sanne), today: "2026-06-15" });
    await months();
    expect(screen.queryByText(/goes by your Start date/)).toBeNull();
  });

  it("opens with Time's App header, Request Time off its action", async () => {
    renderAt("/my-time-off", data, { ...ownerOf(sanne), today: "2026-06-15" });
    await months();

    expect(
      screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
    ).toEqual(["Time"]);
    const header = screen
      .getByRole("heading", { name: "Time", level: 1 })
      .closest("header")!;
    expect(
      within(header).getByRole("button", { name: "Request Time off" }),
    ).toBeVisible();
    const main = screen.getByRole("main");
    expect(main).not.toContainElement(
      screen.getByRole("button", { name: "Request Time off" }),
    );
    expect(
      within(main).getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
    ).toBeVisible();
    expect(
      within(main).getByRole("link", { name: "My Working pattern" }),
    ).toHaveAttribute("href", "/my-time-off/working-pattern");
  });

  it("goes to / for a User who owns no Worker", async () => {
    renderAt("/my-time-off/2026", data, {
      email: "tom@example.com",
      grants: {},
      policies,
    });

    await waitFor(() => expect(location()).toBe("/"));
  });
});

describe("My time off's Nudges", () => {
  beforeEach(() => {
    vi.mocked(useNudges).mockClear();
  });

  it("refetches when a Nudge names the User's own Worker", async () => {
    renderAt("/my-time-off", data, { ...ownerOf(sanne), today: "2026-06-15" });

    await months();
    expect(useNudges).toHaveBeenCalledWith({
      kinds: ["worker"],
      id: sanne.id,
    });
  });
});

describe("/my-time-off/:year", () => {
  it("shows the Leave year starting in :year, whatever today is", async () => {
    renderAt("/my-time-off/2028", data, {
      ...ownerOf(sanne),
      today: "2026-06-15",
    });

    expect(await months()).toEqual(calendarYear(2028));
  });

  it("switches to the Leave year before or after", async () => {
    renderAt("/my-time-off/2028", data, ownerOf(sanne));

    const years = await screen.findByRole("navigation", {
      name: "Leave years",
    });
    expect(
      within(years).getByRole("link", { name: "Previous Leave year" }),
    ).toHaveAttribute("href", "/my-time-off/2027");
    expect(
      within(years).getByRole("link", { name: "Next Leave year" }),
    ).toHaveAttribute("href", "/my-time-off/2029");
  });

  it.each(["26", "next", "2026x"])("is Not found for %s", async (year) => {
    renderAt(`/my-time-off/${year}`, data, ownerOf(sanne));

    expect(
      await screen.findByRole("heading", { name: /not found/i }),
    ).toBeVisible();
  });
});

describe("the calendar", () => {
  it("marks the Worker's days, their Legal Entity's Closures and Worked Holidays, and today", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(sanne),
      today: "2026-12-23",
    });
    await months();

    for (const label of [
      "Tuesday 5 May 2026: Working day, 8 hours: Liberation Day is a Worked Holiday",
      "Wednesday 23 December 2026: Working day, 8 hours, today",
      "Thursday 24 December 2026: Christmas shutdown (Closure)",
      "Friday 25 December 2026: Christmas Day (Holiday)",
      "Saturday 26 December 2026: Weekend",
      "Monday 28 December 2026: Working day, 8 hours",
      // Her Account's Closure isn't hers.
      "Tuesday 29 December 2026: Working day, 8 hours",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(
      screen.getByLabelText(/^Wednesday 23 December 2026/),
    ).toHaveAttribute("aria-current", "date");
  });

  it("shows Floating Holidays as Working days by name, and Closures as before", async () => {
    const netherlands = await policies.addPolicy({
      country: "NL",
      region: null,
      accountId: null,
    });
    if (!netherlands.ok)
      throw new Error("The Netherlands' Policy wasn't added");
    await policies.setHolidays(
      netherlands.value.id,
      {
        kind: "floating",
        typeId: annual.id,
      },
      "2026-06-15",
    );
    try {
      renderAt("/my-time-off/2026", data, {
        ...ownerOf(sanne),
        today: "2026-12-23",
      });
      await months();

      for (const label of [
        "Thursday 24 December 2026: Christmas shutdown (Closure)",
        "Friday 25 December 2026: Working day, 8 hours: Christmas Day is a Floating Holiday",
      ]) {
        expect(screen.getByLabelText(label)).toBeInTheDocument();
      }
    } finally {
      await policies.setHolidays(netherlands.value.id, null, "2026-06-15");
      await policies.removePolicy(netherlands.value.id);
    }
  });

  it("shows a year with no Country-year held from the Working week and Closures", async () => {
    renderAt("/my-time-off/2030", data, ownerOf(sanne));
    await months();

    expect(
      screen.getByLabelText("Wednesday 25 December 2030: Working day, 8 hours"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Saturday 28 December 2030: Weekend"),
    ).toBeInTheDocument();
  });

  it("has a key", async () => {
    renderAt("/my-time-off", data, ownerOf(sanne));

    const key = await screen.findByRole("region", { name: "Key" });
    for (const mark of [
      "Weekend, or a day the Working pattern doesn’t work",
      "Holiday",
      "Closure",
      "Today",
    ]) {
      expect(within(key).getByText(mark)).toBeVisible();
    }
  });
});

/** The day on the calendar whose label starts with `day`. */
const dayButton = (day: string) =>
  screen.getByLabelText(new RegExp(`^${day}:`));

/** The Time off form, once it shows in its dialog. */
const form = async () =>
  within(
    within(
      await screen.findByRole("dialog", { name: "Request Time off" }),
    ).getByRole("form", { name: "Time off" }),
  );

/** Clicks a first and a last day on the calendar. */
async function pick(first: string, last: string) {
  await months();
  fireEvent.click(dayButton(first));
  fireEvent.click(dayButton(last));
  return form();
}

describe("asking for time off", () => {
  it("counts the days clicked, says it goes to an Approver, and requests Leave", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sanne));

    const asking = await pick(
      "Monday 7 September 2026",
      "Sunday 13 September 2026",
    );
    expect(asking.getByRole("combobox", { name: "Type" })).toHaveTextContent(
      "Annual leave",
    );
    const counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent("Counts 5 days");
    expect(counts).toHaveTextContent("Not counted: 2 weekend days");
    expect(counts).toHaveTextContent(
      "Goes to an Approver to approve or decline.",
    );
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    const day = await screen.findByLabelText(
      "Monday 7 September 2026: Working day, 8 hours, Annual leave (Requested)",
    );
    // One edge round the whole day, not one round each half.
    expect(day.querySelectorAll(".border-dashed")).toHaveLength(1);
    expect(
      day.querySelector('[data-part="day"] .border-dashed'),
    ).not.toBeNull();
    await waitFor(() =>
      expect(
        screen.queryByRole("form", { name: "Time off" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("names the Holidays and Closures it passes over", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sanne));

    const asking = await pick(
      "Wednesday 23 December 2026",
      "Thursday 24 December 2026",
    );

    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Not counted: Christmas shutdown (Closure)");
  });

  it("offers Half days: one day's morning or afternoon, a range's afternoon start and midday end", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sanne));

    let asking = await pick(
      "Monday 14 September 2026",
      "Wednesday 16 September 2026",
    );
    fireEvent.click(asking.getByLabelText("From the afternoon"));
    fireEvent.click(asking.getByLabelText("To midday"));
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 2 days");

    fireEvent.click(asking.getByRole("button", { name: "Cancel" }));
    asking = await pick("Monday 21 September 2026", "Monday 21 September 2026");
    fireEvent.click(asking.getByLabelText("Afternoon"));
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 0.5 days");
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    const halfDay = await screen.findByLabelText(
      "Monday 21 September 2026: Working day, 8 hours, Annual leave (Requested) in the afternoon",
    );
    expect(
      halfDay.querySelector(".border-dashed")?.closest("[data-part]"),
    ).toHaveClass("right-0", "w-1/2");
  });

  it("defaults days gone to an Absence Type, recorded straight away", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(sanne),
      today: "2026-06-15",
    });

    const asking = await pick(
      "Wednesday 10 June 2026",
      "Thursday 11 June 2026",
    );

    expect(asking.getByRole("combobox", { name: "Type" })).toHaveTextContent(
      "Sickness",
    );
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Recorded straight away: nobody needs to approve it.");
    fireEvent.click(asking.getByRole("button", { name: "Report Absence" }));

    expect(
      await screen.findByLabelText(
        "Wednesday 10 June 2026: Working day, 8 hours, Sickness (Recorded)",
      ),
    ).toBeInTheDocument();
  });

  it("opens the same form from the button, with date pickers", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sanne));
    await months();

    fireEvent.click(
      screen.getByText("Request Time off", { selector: "button" }),
    );

    const asking = await form();
    expect(asking.getByLabelText("First day")).toBeInTheDocument();
    expect(asking.getByLabelText("Last day")).toBeInTheDocument();
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Click a first and a last day on the calendar");
  });
});

describe("refusing time off", () => {
  it("says why Leave can't start before today", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(sanne),
      today: "2026-06-15",
    });

    const asking = await pick("Monday 1 June 2026", "Monday 1 June 2026");
    await chooseOption(asking, "Type", /^Annual leave \(in /);
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    expect(
      await asking.findByText("Annual leave can’t start before 15 Jun 2026"),
    ).toBeVisible();
    // Beside its field, which is gone to and says it.
    const first = asking.getByRole("button", { name: "First day" });
    expect(first).toHaveFocus();
    expect(first).toHaveAccessibleDescription(
      "1 Jun 2026 Annual leave can’t start before 15 Jun 2026",
    );
    await expectNoToast();
  });

  it("says what other Time off it overlaps, naming it", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sanne));

    let asking = await pick("Monday 5 October 2026", "Tuesday 6 October 2026");
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));
    await screen.findByLabelText(
      "Monday 5 October 2026: Working day, 8 hours, Annual leave (Requested)",
    );
    // From a free day back to a held one: a held day clicked first opens it.
    asking = await pick("Wednesday 7 October 2026", "Tuesday 6 October 2026");
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    expect(await asking.findByRole("alert")).toHaveTextContent(
      "It overlaps your Annual leave, 5 Oct 2026 – 6 Oct 2026 (Requested): change or cancel that first",
    );
  });

  it("says when it has no Working days", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sanne));

    const asking = await pick(
      "Saturday 10 October 2026",
      "Sunday 11 October 2026",
    );
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 0 days: it has no Working days");
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    expect(await asking.findByRole("alert")).toHaveTextContent(
      "It has no Working days",
    );
  });
});

describe("Time off on the calendar", () => {
  it("shows Standing Time off in the key's Types, with Requested's mark", async () => {
    renderAt("/my-time-off", data, ownerOf(sanne));

    const key = await screen.findByRole("region", { name: "Key" });
    expect(within(key).getByText("Annual leave")).toBeVisible();
    expect(within(key).getByText("Sickness")).toBeVisible();
    expect(
      within(key).getByText("Requested: waiting for a decision"),
    ).toBeVisible();
  });
});

/** Adds Time off for `worker`, by them, in `state` once decided. */
async function held(
  worker: { id: string },
  firstDay: string,
  lastDay: string,
  state?: "approved" | "declined",
) {
  const result = await timeOff.addTimeOff(
    {
      workerId: worker.id,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-06-15",
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  if (state) {
    await owner
      .updateTable("timeOff")
      .set({ state })
      .where("id", "=", result.value.id)
      .execute();
  }
  return result.value;
}

/** The opened Time off, once it shows in its dialog. */
const opened = async () =>
  within(
    within(await screen.findByRole("dialog", { name: "Time off" })).getByRole(
      "region",
      { name: "Opened Time off" },
    ),
  );

describe("?timeoff", () => {
  it("opens the Worker's own Time off, with its Type, state, dates, count and History", async () => {
    const requested = await held(sanne, "2026-11-02", "2026-11-04");

    renderAt(`/my-time-off/2026?timeoff=${requested.id}`, data, ownerOf(sanne));

    const shown = await opened();
    expect(shown.getByRole("heading", { name: "Annual leave" })).toBeVisible();
    expect(shown.getByText("Requested")).toBeVisible();
    expect(shown.getByText(/2 Nov 2026 – 4 Nov 2026/)).toBeVisible();
    expect(shown.getByText(/3 days/)).toBeVisible();
    expect(
      within(shown.getByRole("region", { name: "History" })).getByText(
        reading(/^Requested by Sanne Visser, \d+ \w+ \d{4}, \d\d:\d\d$/),
      ),
    ).toBeVisible();
  });

  describe("near midnight", () => {
    const { TZ } = process.env;
    afterEach(() => {
      if (TZ === undefined) delete process.env.TZ;
      else process.env.TZ = TZ;
    });

    it("says when it was asked for in the reader's zone, and the days off as they are", async () => {
      const requested = await held(sanne, "2026-06-30", "2026-07-01");
      await owner
        .updateTable("history")
        .set({ at: new Date("2026-06-30T23:30:00Z") })
        .where("recordId", "=", requested.id)
        .execute();

      for (const [zone, at] of [
        ["Pacific/Auckland", "1 Jul 2026, 11:30"],
        ["America/New_York", "30 Jun 2026, 19:30"],
      ] as const) {
        process.env.TZ = zone;
        renderAt(
          `/my-time-off/2026?timeoff=${requested.id}`,
          data,
          ownerOf(sanne),
        );

        const shown = await opened();
        expect(
          within(shown.getByRole("region", { name: "History" })).getByText(
            reading(new RegExp(`^Requested by Sanne Visser, ${at}$`)),
          ),
        ).toBeVisible();
        expect(shown.getByText(/30 Jun 2026 – 1 Jul 2026/)).toBeVisible();
        expect(shown.getByText(/2 days/)).toBeVisible();
        cleanup();
      }
    });
  });

  it("drops an id the User may not see, quietly", async () => {
    const theirs = await held(luka, "2026-11-09", "2026-11-09");

    renderAt(`/my-time-off/2026?timeoff=${theirs.id}`, data, ownerOf(sanne));

    await waitFor(() => expect(location()).toBe("/my-time-off/2026"));
    expect(
      screen.queryByRole("region", { name: "Opened Time off" }),
    ).not.toBeInTheDocument();
  });

  it("goes to the Leave year the Time off is in, including when the address gives none", async () => {
    const next = await held(sanne, "2027-05-03", "2027-05-04");

    renderAt(`/my-time-off?timeoff=${next.id}`, data, ownerOf(sanne));
    await waitFor(() =>
      expect(location()).toBe(`/my-time-off/2027?timeoff=${next.id}`),
    );
    await opened();
  });

  it("goes to that Leave year from another year's address", async () => {
    const next = await held(sanne, "2027-05-10", "2027-05-10");

    renderAt(`/my-time-off/2026?timeoff=${next.id}`, data, ownerOf(sanne));

    await waitFor(() =>
      expect(location()).toBe(`/my-time-off/2027?timeoff=${next.id}`),
    );
  });

  it("opens Time off clicked on the calendar", async () => {
    await held(sanne, "2026-11-16", "2026-11-17");
    renderAt("/my-time-off/2026", data, ownerOf(sanne));
    await months();

    fireEvent.click(
      screen.getByLabelText(
        "Monday 16 November 2026: Working day, 8 hours, Annual leave (Requested)",
      ),
    );

    expect(
      (await opened()).getByText(/16 Nov 2026 – 17 Nov 2026/),
    ).toBeVisible();
  });
});

describe("what a Worker does to their Time off", () => {
  it("withdraws a Requested request, which then sits under Declined and Cancelled", async () => {
    const requested = await held(sanne, "2026-11-23", "2026-11-24");
    renderAt(`/my-time-off/2026?timeoff=${requested.id}`, data, ownerOf(sanne));

    fireEvent.click((await opened()).getByRole("button", { name: "Withdraw" }));
    expect(await findToast("status")).toHaveTextContent(
      "Withdrew the request for Annual leave",
    );

    const shown = await opened();
    expect(await shown.findByText("Cancelled")).toBeVisible();
    expect(
      shown.getByText(
        reading(/^Withdrawn by Sanne Visser, \d+ \w+ \d{4}, \d\d:\d\d$/),
      ),
    ).toBeVisible();
    fireEvent.click(shown.getByRole("button", { name: "Close" }));
    const list = await screen.findByRole("region", {
      name: "Declined and Cancelled",
    });
    expect(
      within(list).getByRole("link", { name: /Annual leave, 23 Nov 2026/ }),
    ).toBeVisible();
  });

  it("changes a Requested request's dates, and it stays Requested", async () => {
    const requested = await held(sanne, "2026-11-30", "2026-12-02");
    renderAt(`/my-time-off/2026?timeoff=${requested.id}`, data, ownerOf(sanne));

    fireEvent.click(
      (await opened()).getByRole("button", { name: "Change dates" }),
    );
    const changing = within(
      await screen.findByRole("form", { name: "Change dates" }),
    );
    expect(changing.getByText(/It stays Requested/)).toBeVisible();
    fireEvent.click(changing.getByLabelText("To midday"));
    // Once it's said what that does to its Approval steps.
    const save = changing.getByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    const shown = await opened();
    expect(
      await shown.findByText(
        /^Changed to 30 Nov 2026 – 2 Dec 2026 \(morning\) by Sanne Visser/,
      ),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole("form", { name: "Change dates" }),
      ).not.toBeInTheDocument(),
    );
    expect(shown.getByText("Requested")).toBeVisible();
    expect(shown.getByText(/2.5 days/)).toBeVisible();
  });

  it("only gives back days of begun Approved Leave, and can't cancel it", async () => {
    const begun = await held(sanne, "2026-06-15", "2026-06-19", "approved");
    renderAt(`/my-time-off/2026?timeoff=${begun.id}`, data, ownerOf(sanne));

    const shown = await opened();
    expect(shown.getByRole("button", { name: "Give back days" })).toBeVisible();
    expect(
      shown.queryByRole("button", { name: "Cancel Time off" }),
    ).not.toBeInTheDocument();
  });

  it("cancels Approved Leave that hasn't begun", async () => {
    const booked = await held(sanne, "2026-12-07", "2026-12-08", "approved");
    renderAt(`/my-time-off/2026?timeoff=${booked.id}`, data, ownerOf(sanne));

    const shown = await opened();
    fireEvent.click(shown.getByRole("button", { name: "Cancel Time off" }));
    const question = within(
      shown.getByRole("group", { name: "Cancel Annual leave?" }),
    );
    expect(question.getByText(/You can’t undo this/)).toBeVisible();

    // Never mind leaves it be, and gives focus back.
    fireEvent.click(question.getByRole("button", { name: "Never mind" }));
    const cancel = shown.getByRole("button", { name: "Cancel Time off" });
    expect(cancel).toHaveFocus();
    expect(shown.getByText("Approved")).toBeVisible();

    fireEvent.click(cancel);
    fireEvent.click(shown.getByRole("button", { name: "Cancel it" }));
    expect(await shown.findByText("Cancelled")).toBeVisible();
    expect(await findToast("status")).toHaveTextContent(
      "Cancelled Annual leave",
    );
  });

  it("says an Approver can, where the Worker may do nothing", async () => {
    const over = await held(sanne, "2026-06-22", "2026-06-22", "approved");
    renderAt(`/my-time-off/2026?timeoff=${over.id}`, data, {
      ...ownerOf(sanne),
      today: "2026-06-24",
    });

    expect(
      (await opened()).getByText("You can’t change this now: an Approver can."),
    ).toBeVisible();
  });

  it("refuses a change the Worker may not make, saying why", async () => {
    const declined = await held(sanne, "2026-12-14", "2026-12-14", "declined");
    renderAt(`/my-time-off/2026?timeoff=${declined.id}`, data, ownerOf(sanne));

    const shown = await opened();
    expect(
      shown.queryByRole("button", { name: "Withdraw" }),
    ).not.toBeInTheDocument();
    expect(
      shown.getByText(
        "Nothing more can happen to this: ask again with a new request.",
      ),
    ).toBeVisible();
  });

  it("lists the year's Declined Time off, opening it in a dialog", async () => {
    await held(sanne, "2026-12-15", "2026-12-15", "declined");
    renderAt("/my-time-off/2026", data, ownerOf(sanne));

    const list = await screen.findByRole("region", {
      name: "Declined and Cancelled",
    });
    fireEvent.click(
      within(list).getByRole("link", { name: /Annual leave, 15 Dec 2026/ }),
    );

    const [badge] = await (await opened()).findAllByText("Declined");
    expect(badge).toBeVisible();
    expect(badge).toHaveAttribute("data-tone", "critical");
  });
});

describe("Balances", () => {
  const tendai = worker("Tendai Moyo");

  /** The Balances strip, once it shows. */
  const strip = async () =>
    within(await screen.findByRole("region", { name: "Balances" }));

  it("shows one per Type that counts, with its Leave year, days left and what's taken, booked and awaiting a decision", async () => {
    // Taken: 1–2 June, Recorded; booked: 15 June (today); awaiting: 7–8 July.
    for (const [first, last] of [
      ["2026-06-01", "2026-06-02"],
      ["2026-06-15", "2026-06-15"],
    ] as const) {
      await owner
        .insertInto("timeOff")
        .values({
          id: `01KH0000000000000000000B${first.slice(-1)}${last.slice(-1)}`,
          workerId: tendai.id,
          typeId: annual.id,
          state: "recorded",
          firstDay: first,
          lastDay: last,
          createdBy: tendaiUser,
          updatedBy: tendaiUser,
        })
        .execute();
    }
    await owner
      .insertInto("timeOffDays")
      .values(
        [
          ["01KH0000000000000000000B12", "2026-06-01"],
          ["01KH0000000000000000000B12", "2026-06-02"],
          ["01KH0000000000000000000B55", "2026-06-15"],
        ].map(([timeOffId, date]) => ({
          timeOffId: timeOffId!,
          date: date!,
          amount: "1",
          minutes: 480,
        })),
      )
      .execute();
    const asked = await timeOff.addTimeOff(
      {
        workerId: tendai.id,
        typeId: annual.id,
        firstDay: "2026-07-07",
        lastDay: "2026-07-08",
        startsAfternoon: true,
        endsMorning: false,
      },
      "2026-06-15",
    );
    expect(asked.ok).toBe(true);

    renderAt("/my-time-off/2026", data, {
      ...ownerOf(tendai),
      today: "2026-06-15",
    });

    const balances = await strip();
    const balance = within(balances.getByText("Annual leave").closest("li")!);
    expect(balance.getByText("Annual leave")).toBeVisible();
    expect(balance.getByText("1 Jan 2026 – 31 Dec 2026")).toBeVisible();
    expect(balance.getByText("20.5 days left")).toBeVisible();
    expect(balance.getByText("of 25 days")).toBeVisible();
    expect(
      balance.getByText("2 taken · 1 booked · 1.5 awaiting a decision"),
    ).toBeVisible();
    expect(balances.queryByText("Sickness")).not.toBeInTheDocument();
  });

  it("opens to say how the Entitlement is made up", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(tendai));

    fireEvent.click(
      (await strip()).getByRole("button", { name: /Annual leave/ }),
    );

    expect(
      await screen.findByText(
        "The Policy gives 25 days of Annual leave a Leave year.",
      ),
    ).toBeVisible();
  });

  it("tells the Worker each Yearly addition, with its reason, two alike included", async () => {
    const jon = worker("Jón Einarsson");
    await db.transaction().execute(async (trx) => {
      for (let made = 0; made < 2; made += 1) {
        await insertYearlyAddition(
          trx,
          {
            workerId: jon.id,
            typeId: annual.id,
            country: jon.country,
            days: 5,
            firstYearStart: "2026-01-01",
            lastYearStart: null,
            reason: "Extra days by law",
          },
          SYSTEM,
        );
      }
    });
    renderAt("/my-time-off/2026", data, ownerOf(jon));

    const card = (await strip()).getByRole("button", { name: /Annual leave/ });
    expect(card).toHaveTextContent("of 35 days");
    fireEvent.click(card);

    expect(
      await screen.findByText(
        "The Policy gives 25 days of Annual leave a Leave year.",
      ),
    ).toBeVisible();
    expect(
      screen.getAllByText(
        "A Yearly addition gives 5 days more: “Extra days by law”.",
      ),
    ).toHaveLength(2);
  });

  it("adds the Worker's Floating Holidays, and says how many", async () => {
    const thandiwe = worker("Thandiwe Nkosi");
    const southAfrica = await policies.addPolicy({
      country: "ZA",
      region: null,
      accountId: null,
    });
    if (!southAfrica.ok) throw new Error("South Africa was refused");
    await policies.setHolidays(
      southAfrica.value.id,
      {
        kind: "floating",
        typeId: annual.id,
      },
      "2026-06-15",
    );
    renderAt("/my-time-off/2026", data, ownerOf(thandiwe));

    // South Africa's 11 Holidays on a weekday in 2026: two are Saturdays.
    const balances = await strip();
    expect(balances.getByText("36 days left")).toBeVisible();
    fireEvent.click(balances.getByRole("button", { name: /Annual leave/ }));
    expect(
      await screen.findByText(
        "Holidays float: 11 fall on a Working day this Leave year, adding 11 days.",
      ),
    ).toBeVisible();
  });

  it("adds the Worker's Adjustments, each with its days, reason, who and when", async () => {
    const lotte = worker("Lotte Peeters");
    const alice = {
      id: "auth0|alice",
      name: "Alice",
      email: "alice@example.com",
    };
    await createEntitlementsData(db, alice, memoryPublisher()).addAdjustment(
      {
        workerId: lotte.id,
        typeId: annual.id,
        days: 3,
        reason: "Carried over from last year",
        leaveYear: "this",
      },
      "2026-06-15",
    );
    renderAt("/my-time-off/2026", data, ownerOf(lotte));

    const balance = await strip();
    expect(balance.getByText("of 28 days")).toBeVisible();
    fireEvent.click(balance.getByRole("button", { name: /Annual leave/ }));

    expect(
      await screen.findByText(
        reading(
          /^Alice added 3 days on \d+ \w+ \d{4}: “Carried over from last year”\.$/,
        ),
      ),
    ).toBeVisible();
  });

  it("says what a request leaves, and warns when it's more than is left", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(tendai));

    let asking = await pick("Monday 2 November 2026", "Friday 6 November 2026");
    let counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent(
      "Leaves 15.5 days of Annual leave in the Leave year to 31 Dec 2026.",
    );
    expect(counts).not.toHaveTextContent("more Annual leave than is left");

    fireEvent.click(asking.getByRole("button", { name: "Cancel" }));
    asking = await pick("Monday 2 November 2026", "Friday 4 December 2026");
    counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent(
      "Leaves Annual leave 4.5 days over in the Leave year to 31 Dec 2026.",
    );
    expect(counts).toHaveTextContent(
      "That’s 4.5 days more Annual leave than is left.",
    );
    // Warned, never refused.
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));
    expect(await (await strip()).findByText("4.5 days over")).toBeVisible();
  });
});

/**
 * Recorded Annual leave of `workerId`, a whole day on each of `dates`, or
 * Requested with `state`.
 */
async function recorded(
  workerId: string,
  id: string,
  dates: string[],
  state: "recorded" | "requested" = "recorded",
) {
  await owner
    .insertInto("timeOff")
    .values({
      id,
      workerId,
      typeId: annual.id,
      state,
      firstDay: dates[0]!,
      lastDay: dates.at(-1)!,
      createdBy: tendaiUser,
      updatedBy: tendaiUser,
    })
    .execute();
  await owner
    .insertInto("timeOffDays")
    .values(
      dates.map((date) => ({ timeOffId: id, date, amount: "1", minutes: 480 })),
    )
    .execute();
}

/**
 * A Carry-over of `workerId`'s Annual leave out of 2025 into 2026, of
 * `days` from `leftOver`, by a cap of 5 for `expiryMonths`.
 */
async function carriedInto2026(
  workerId: string,
  id: string,
  {
    days,
    leftOver = days,
    expiryMonths = 3,
  }: { days: number; leftOver?: number; expiryMonths?: number | null },
) {
  await owner
    .insertInto("carryOvers")
    .values({
      id,
      workerId,
      typeId: annual.id,
      yearFirstDay: "2025-01-01",
      yearLastDay: "2025-12-31",
      anchor: "2026-01-01",
      deficitCarries: days < 0,
      allowance: "25",
      leftOver: String(leftOver),
      deficit: String(Math.min(days, 0)),
    })
    .execute();
  await owner
    .insertInto("carryOverTierParts")
    .values({
      carryOverId: id,
      tier: 1,
      cap: "5",
      expiryMonths,
      useBy: expiryDateOf("2026-01-01", expiryMonths),
      days: String(Math.max(days, 0)),
    })
    .execute();
}

describe("a Type counted in hours", () => {
  const rafael = worker("Rafael Almonte");

  let made: Promise<{ id: string }> | undefined;
  /** Dominican Republic's Policy: a 7h 30m Standard day, 150h of Hourly leave. */
  const hourly = () => (made ??= hourlyPolicy());
  async function hourlyPolicy() {
    const added = await policies.addType({
      name: "Hourly leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Hourly leave was refused");
    const country = await policies.addPolicy({
      country: "DO",
      region: null,
      accountId: null,
    });
    if (!country.ok) throw new Error("Dominican Republic was refused");
    await policies.setStandardDay(country.value.id, 450, "2026-06-15");
    await policies.setPolicyType(
      country.value.id,
      added.value.id,
      {
        approval: false,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 150 * 60,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    return added.value;
  }

  it("is named with its unit in the request form's Type picker, each Type with its own", async () => {
    await hourly();
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(rafael),
      today: "2026-06-15",
    });

    const asking = await pick(
      "Monday 7 September 2026",
      "Monday 7 September 2026",
    );
    const picker = asking.getByRole("combobox", { name: "Type" });
    fireEvent.click(picker);
    fireEvent.keyDown(picker, { key: "Enter" });
    const options = within(await screen.findByRole("listbox"));

    expect(
      options.getByRole("option", { name: "Hourly leave (in hours)" }),
    ).toBeInTheDocument();
    expect(
      options.getByRole("option", { name: "Annual leave (in days)" }),
    ).toBeInTheDocument();
  });

  it("has a Balance of the counted days' minutes, in hours and minutes", async () => {
    const type = await hourly();
    // Monday 3 August in the afternoon to Tuesday 4: 3h 45m and 7h 30m.
    const asked = await timeOff.addTimeOff(
      {
        workerId: rafael.id,
        typeId: type.id,
        firstDay: "2026-08-03",
        lastDay: "2026-08-04",
        startsAfternoon: true,
        endsMorning: false,
      },
      "2026-06-15",
    );
    expect(asked.ok).toBe(true);

    renderAt("/my-time-off/2026", data, {
      ...ownerOf(rafael),
      today: "2026-06-15",
    });

    const balance = within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Hourly leave")
        .closest("li")!,
    );
    expect(balance.getByText("138h 45m left")).toBeVisible();
    expect(balance.getByText("of 150h")).toBeVisible();
    expect(
      balance.getByText("0h taken · 11h 15m booked · 0h awaiting a decision"),
    ).toBeVisible();
    fireEvent.click(balance.getByRole("button", { name: /Hourly leave/ }));
    expect(
      await screen.findByText(
        "The Policy gives 150h of Hourly leave a Leave year.",
      ),
    ).toBeVisible();
  });

  it("opens Open Absence with what it counts so far in hours", async () => {
    await hourly();
    const country = (await policies.policiesInUse()).find(
      ({ country }) => country === "DO",
    )!;
    const added = await policies.addType({
      name: "Hourly sickness",
      family: "absence",
    });
    if (!added.ok) throw new Error("Hourly sickness was refused");
    await policies.setPolicyType(
      country.id,
      added.value.id,
      {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 80 * 60,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    // Wednesday 10 June to Monday 15 June: four 7h 30m days.
    const open = await timeOff.addOpenAbsence(
      {
        workerId: rafael.id,
        typeId: added.value.id,
        firstDay: "2026-06-10",
        startsAfternoon: false,
      },
      "2026-06-15",
    );
    if (!open.ok) throw new Error(`Refused: ${JSON.stringify(open)}`);

    renderAt(`/my-time-off/2026?timeoff=${open.value.id}`, data, {
      ...ownerOf(rafael),
      today: "2026-06-15",
    });

    expect((await opened()).getByText(/30h so far/)).toBeVisible();
  });
});

describe("Balances with a Carry-over", () => {
  /** The Annual leave card, once it shows. */
  const card = async () =>
    within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Annual leave")
        .closest("li")!,
    );
  // 5 days carried of 7.5 left, to use by 31 March: Time off on 19
  // January and 2 March uses 2 of them.
  const valentina = worker("Valentina Rodríguez");
  // 5 days carried, all used by a week in March.
  const andres = worker("Andrés Paredes");

  beforeAll(async () => {
    await carriedInto2026(valentina.id, "01KH000000000000000000CV01", {
      days: 5,
      leftOver: 7.5,
    });
    await recorded(valentina.id, "01KH000000000000000000CV02", ["2026-01-19"]);
    await recorded(valentina.id, "01KH000000000000000000CV03", ["2026-03-02"]);
    await carriedInto2026(andres.id, "01KH000000000000000000CA01", {
      days: 5,
    });
    await recorded(andres.id, "01KH000000000000000000CA02", [
      "2026-03-16",
      "2026-03-17",
      "2026-03-18",
      "2026-03-19",
      "2026-03-20",
    ]);
  });

  it("keeps the whole Balance as its headline, with a row of days carried and a This year's row", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(valentina),
      today: "2026-02-09",
    });

    const balance = await card();
    expect(balance.getByText("28 days left")).toBeVisible();
    expect(balance.getByText("of 30 days")).toBeVisible();
    expect(balance.getByText("Carried from 2025")).toBeVisible();
    expect(balance.getByText("3 of 5 left")).toBeVisible();
    expect(balance.getByText("use by 31 Mar")).toHaveClass("text-warning-text");
    expect(balance.getByText("This year’s")).toBeVisible();
    expect(balance.getByText("25 of 25 left")).toBeVisible();
    expect(screen.queryByText(/Only an Administrator/)).toBeNull();
  });

  it("gives the days to go in the last fortnight", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(valentina),
      today: "2026-03-24",
    });

    expect((await card()).getByText("use by 31 Mar, 8 days to go")).toHaveClass(
      "text-warning-text",
    );
  });

  it("says what lapsed once the expiry date has passed, and takes it off", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(valentina),
      today: "2026-05-12",
    });

    const balance = await card();
    expect(balance.getByText("25 days left")).toBeVisible();
    expect(balance.getByText("of 27 days")).toBeVisible();
    expect(balance.getByText("0 of 5 left")).toBeVisible();
    expect(balance.getByText("3 days lapsed on 31 Mar")).not.toHaveClass(
      "text-warning-text",
    );
    expect(balance.getByText("25 of 25 left")).toBeVisible();
  });

  it("says all are in use when Time off before the expiry date uses them, and all used after it", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(andres),
      today: "2026-02-09",
    });
    let balance = await card();
    expect(balance.getByText("0 of 5 left")).toBeVisible();
    expect(balance.getByText("all in use")).not.toHaveClass(
      "text-warning-text",
    );
    cleanup();

    renderAt("/my-time-off/2026", data, {
      ...ownerOf(andres),
      today: "2026-05-12",
    });
    balance = await card();
    expect(balance.getByText("all used by 31 Mar")).toBeVisible();
    // Nothing lapsed: an Entitlement of 30, 5 of it used.
    expect(balance.getByText("25 days left")).toBeVisible();
    expect(balance.getByText("of 30 days")).toBeVisible();
  });

  it("says carried days that never expire never expire", async () => {
    const gudrun = worker("Guðrún Sigurðardóttir");
    await carriedInto2026(gudrun.id, "01KH000000000000000000CG01", {
      days: 4,
      expiryMonths: null,
    });
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(gudrun),
      today: "2026-05-12",
    });

    const balance = await card();
    expect(balance.getByText("4 of 4 left")).toBeVisible();
    expect(balance.getByText("never expire")).not.toHaveClass(
      "text-warning-text",
    );
  });

  it("has no row for a deficit carried over: This year's says it", async () => {
    const sefo = worker("Sefo Tuilagi");
    await carriedInto2026(sefo.id, "01KH000000000000000000CS01", {
      days: -2,
      expiryMonths: null,
    });
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(sefo),
      today: "2026-05-12",
    });

    const balance = await card();
    expect(balance.getByText("23 days left")).toBeVisible();
    expect(balance.queryByText(/^Carried from/)).not.toBeInTheDocument();
    expect(balance.getByText("This year’s")).toBeVisible();
    expect(balance.getByText("25 less 2 days over last year")).toBeVisible();
    expect(balance.getByText("23 of 23 left")).toBeVisible();
  });

  it("is the single row it is today without a Carry-over", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(worker("Youssef Mansour")),
      today: "2026-05-12",
    });

    const balance = await card();
    expect(balance.getByText("of 25 days")).toBeVisible();
    expect(balance.queryByText(/^Carried from/)).not.toBeInTheDocument();
    expect(balance.queryByText("This year’s")).not.toBeInTheDocument();
  });

  it("opens to say what carried over and why, that carried days go first and until when, and what will lapse", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(valentina),
      today: "2026-02-09",
    });
    fireEvent.click(
      (await card()).getByRole("button", { name: /Annual leave/ }),
    );

    expect(
      await screen.findByText(
        "5 days carried over from the Leave year to 31 Dec 2025: 7.5 days were left, and the Policy carried over up to 5 days.",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Carried-over days are used first, until 31 Mar 2026. Time off up to then uses 2 days of them, so 3 days will lapse unless more is taken by then.",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          element.textContent ===
            "That’s an Entitlement of 30 days from 1 Jan 2026 to 31 Dec 2026.",
      ),
    ).toBeVisible();
  });

  it("opens, once expired, to say what lapsed", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(valentina),
      today: "2026-05-12",
    });
    fireEvent.click(
      (await card()).getByRole("button", { name: /Annual leave/ }),
    );

    expect(
      await screen.findByText(
        "They could be used until 31 Mar 2026. 2 days were used by then, so 3 days lapsed.",
      ),
    ).toBeVisible();
  });

  describe("asking for time off with carried days", () => {
    // 3 of Valentina's 5 carried days are unused before 31 March.
    const counts = (asking: Awaited<ReturnType<typeof form>>) =>
      asking.getByRole("region", { name: "What it counts" });

    it("says what each pot goes from and to, and warns that carried days will still lapse", async () => {
      renderAt("/my-time-off/2026", data, {
        ...ownerOf(valentina),
        today: "2026-02-09",
      });

      const asking = counts(
        await pick("Monday 9 March 2026", "Tuesday 10 March 2026"),
      );
      expect(asking).toHaveTextContent(
        "2 carried from 2025 (use by 31 Mar): 3 → 1 left",
      );
      expect(asking).toHaveTextContent("0 from this year’s: 25 → 25 left");
      expect(
        within(asking).getByText(
          "1 day carried from 2025 will lapse after 31 Mar 2026.",
        ),
      ).toHaveClass("text-warning-text");
      expect(asking).not.toHaveTextContent(/Leaves .* of Annual leave/);
    });

    it("warns that days after the expiry date can't come from carried over", async () => {
      renderAt("/my-time-off/2026", data, {
        ...ownerOf(valentina),
        today: "2026-02-09",
      });

      const asking = counts(
        await pick("Monday 13 April 2026", "Tuesday 14 April 2026"),
      );
      expect(asking).toHaveTextContent(
        "0 carried from 2025 (use by 31 Mar): 3 → 3 left",
      );
      expect(asking).toHaveTextContent("2 from this year’s: 25 → 23 left");
      expect(asking).toHaveTextContent(
        "Days after 31 Mar can’t come from those carried from 2025: 3 days carried from 2025 will lapse after 31 Mar 2026.",
      );
    });

    it("warns of nothing lapsing when the request uses every carried day", async () => {
      renderAt("/my-time-off/2026", data, {
        ...ownerOf(valentina),
        today: "2026-02-09",
      });

      const asking = counts(
        await pick("Monday 9 March 2026", "Friday 13 March 2026"),
      );
      expect(asking).toHaveTextContent(
        "3 carried from 2025 (use by 31 Mar): 3 → 0 left",
      );
      expect(asking).toHaveTextContent("2 from this year’s: 25 → 23 left");
      expect(asking).not.toHaveTextContent(/lapse/);
    });

    it("says the one sentence once the carried days have expired", async () => {
      renderAt("/my-time-off/2026", data, {
        ...ownerOf(valentina),
        today: "2026-05-12",
      });

      const asking = counts(
        await pick("Monday 8 June 2026", "Tuesday 9 June 2026"),
      );
      expect(asking).toHaveTextContent(
        "Leaves 23 days of Annual leave in the Leave year to 31 Dec 2026.",
      );
      expect(asking).not.toHaveTextContent(/carried over/);
    });
  });
});

describe("The forecast at the Leave year's end", () => {
  /** The Annual leave card, once it shows. */
  const card = async () =>
    within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Annual leave")
        .closest("li")!,
    );
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  /** An Adjustment of `days` to `workerId`'s Annual leave in 2026. */
  const adjusted = async (workerId: string, days: number) => {
    const made = await createEntitlementsData(
      db,
      alice,
      memoryPublisher(),
    ).addAdjustment(
      {
        workerId,
        typeId: annual.id,
        days,
        reason: "Booked elsewhere",
        leaveYear: "this",
      },
      "2026-06-15",
    );
    if (!made.ok) throw new Error("The Adjustment was refused");
  };
  // Malaysia's Policy carries up to 5 days of Annual leave, for 3 months.
  // Farah has 7.5 days left of 2026 with a Requested day counted.
  const farah = worker("Farah Ismail");

  beforeAll(async () => {
    const malaysia = await policies.addPolicy({
      country: "MY",
      region: null,
      accountId: null,
    });
    if (!malaysia.ok) throw new Error("Malaysia's Policy wasn't added");
    await policies.setPolicyType(
      malaysia.value.id,
      annual.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    await adjusted(farah.id, -16.5);
    await recorded(
      farah.id,
      "01KH000000000000000000FF01",
      ["2026-11-16"],
      "requested",
    );
  });

  it("says in the year's last three months what will carry over and lapse, as the Policy stands", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(farah),
      today: "2026-10-01",
    });

    const balance = await card();
    expect(balance.getByText("7.5 days left")).toBeVisible();
    expect(balance.getByText("On 31 Dec:")).toBeVisible();
    expect(
      balance.getByText("5 days will carry over · 2.5 days will lapse"),
    ).toBeVisible();
    expect(
      balance.getByText("usable to 31 Mar, as the Policy stands"),
    ).toBeVisible();
  });

  it("says nothing before the last three months, nor on next Leave year's page", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(farah),
      today: "2026-09-30",
    });
    expect((await card()).queryByText("On 31 Dec:")).not.toBeInTheDocument();
    cleanup();

    renderAt("/my-time-off/2027", data, {
      ...ownerOf(farah),
      today: "2026-11-02",
    });
    const balance = await card();
    expect(balance.getByText("of 25 days")).toBeVisible();
    expect(balance.queryByText(/will carry over/)).not.toBeInTheDocument();
  });

  it("still shows where the Policy carries nothing: all that's left will lapse", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(worker("Aigerim Seitkali")),
      today: "2026-11-02",
    });

    const balance = await card();
    expect(
      balance.getByText("nothing will carry over · 25 days will lapse"),
    ).toBeVisible();
    expect(balance.getByText("as the Policy stands")).toBeVisible();
  });

  it("says in one sentence that a deficit will be written off", async () => {
    const juliana = worker("Juliana Ospina");
    await adjusted(juliana.id, -27);
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(juliana),
      today: "2026-11-02",
    });

    const balance = await card();
    expect(balance.getByText("2 days over")).toBeVisible();
    expect(balance.getByText("2 days over will be written off")).toBeVisible();
  });

  it("gives way, once the year has ended, to what its Carry-over carried and lapsed", async () => {
    const thandiwe = worker("Thandiwe Nkosi");
    await carriedInto2026(thandiwe.id, "01KH000000000000000000FT01", {
      days: 5,
      leftOver: 7.5,
    });
    renderAt("/my-time-off/2025", data, {
      ...ownerOf(thandiwe),
      today: "2026-11-02",
    });

    const balance = await card();
    expect(balance.getByText("When the year ended:")).toBeVisible();
    expect(
      balance.getByText("5 days carried over · 2.5 days lapsed"),
    ).toBeVisible();
    expect(balance.queryByText(/as the Policy stands/)).not.toBeInTheDocument();
  });
});

describe("Balances following the Policy", () => {
  const mariana = worker("Mariana Quispe");

  it("show a changed Allowance and Leave year start at once, and none for a withdrawn Type", async () => {
    const bolivia = await policies.addPolicy({
      country: "BO",
      region: null,
      accountId: null,
    });
    if (!bolivia.ok) throw new Error("Bolivia's Policy wasn't added");
    await policies.setPolicyType(
      bolivia.value.id,
      annual.id,
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 30, carryOver: noCarryOver },
      },
      setUpDay,
    );
    await policies.setLeaveYear(bolivia.value.id, { day: 1, month: 4 });

    renderAt("/my-time-off/2026", data, ownerOf(mariana));
    const balances = within(
      await screen.findByRole("region", { name: "Balances" }),
    );
    expect(balances.getByText("30 days left")).toBeVisible();
    expect(balances.getByText("1 Apr 2026 – 31 Mar 2027")).toBeVisible();
    cleanup();

    await policies.withdrawPolicyType(bolivia.value.id, annual.id, setUpDay);
    renderAt("/my-time-off/2026", data, ownerOf(mariana));
    await months();
    expect(
      screen.queryByRole("region", { name: "Balances" }),
    ).not.toBeInTheDocument();
  });
});

describe("Open Absence", () => {
  // Workers in Countries Time holds no Holidays for: Monday to Friday.
  const aminata = worker("Aminata Diop");
  const grace = worker("Grace Nakato");
  const sione = worker("Sione Taufa");
  const sickness = async () =>
    (await policies.listTypes()).find(({ name }) => name === "Sickness")!;

  /** Open Sickness for `worker` from `firstDay`, reported on 15 June. */
  async function openFor(worker: { id: string }, firstDay: string) {
    const result = await timeOff.addOpenAbsence(
      {
        workerId: worker.id,
        typeId: (await sickness()).id,
        firstDay,
        startsAfternoon: false,
      },
      "2026-06-15",
    );
    if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
    return result.value;
  }

  it("is reported with “I don’t know when I’ll be back”, counting to today, and runs to today on the calendar", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(aminata));

    const asking = await pick(
      "Wednesday 10 June 2026",
      "Wednesday 10 June 2026",
    );
    fireEvent.click(asking.getByLabelText("I don’t know when I’ll be back"));
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent(
      "Counts 4 days so far, growing each Working day until you end it",
    );
    fireEvent.click(asking.getByRole("button", { name: "Report Absence" }));

    expect(
      await screen.findByLabelText(
        "Monday 15 June 2026: Working day, 8 hours, Sickness (Recorded), today",
      ),
    ).toBeInTheDocument();
    expect(dayButton("Tuesday 16 June 2026")).toHaveAccessibleName(
      "Tuesday 16 June 2026: Working day, 8 hours",
    );
  });

  it("isn't offered for a Type that needs approval, or starting after today", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(aminata));

    let asking = await pick("Monday 22 June 2026", "Monday 22 June 2026");
    await chooseOption(asking, "Type", /^Sickness \(in /);
    expect(
      asking.queryByLabelText("I don’t know when I’ll be back"),
    ).not.toBeInTheDocument();
    fireEvent.click(asking.getByRole("button", { name: "Cancel" }));

    asking = await pick("Monday 8 June 2026", "Monday 8 June 2026");
    await chooseOption(asking, "Type", /^Annual leave \(in /);
    expect(
      asking.queryByLabelText("I don’t know when I’ll be back"),
    ).not.toBeInTheDocument();
  });

  it("opens counting so far, says what Leave it runs into, and can't end past it", async () => {
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH00000000000000000000K1",
        workerId: grace.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-11",
        lastDay: "2026-06-11",
        createdBy: { id: "auth0|alice", name: "Alice", email: "a@b.c" },
        updatedBy: { id: "auth0|alice", name: "Alice", email: "a@b.c" },
      })
      .execute();
    const absence = await openFor(grace, "2026-06-09");
    renderAt(`/my-time-off/2026?timeoff=${absence.id}`, data, ownerOf(grace));

    const shown = await opened();
    expect(
      shown.getByText(/From 9 Jun 2026, with no last day yet/),
    ).toBeVisible();
    expect(shown.getByText(/4 days so far/)).toBeVisible();
    expect(
      shown.getByText(
        "It runs into your Annual leave, 11 Jun 2026 (Approved): those days stay Annual leave and aren’t counted here.",
      ),
    ).toBeVisible();
    fireEvent.click(shown.getByRole("button", { name: "Close" }));
    expect(
      await screen.findByLabelText(
        "Thursday 11 June 2026: Working day, 8 hours, Annual leave (Approved)",
      ),
    ).toBeInTheDocument();
  });

  it("is ended from its dialog by giving it a last day", async () => {
    const absence = await openFor(sione, "2026-06-10");
    renderAt(`/my-time-off/2026?timeoff=${absence.id}`, data, ownerOf(sione));

    fireEvent.click((await opened()).getByRole("button", { name: "End it" }));
    const endForm = await screen.findByRole("form", { name: "End Absence" });
    const ending = within(endForm);
    fireEvent.click(ending.getByLabelText("To midday"));
    expect(endForm).toHaveTextContent("Counts 3.5 days");
    fireEvent.click(ending.getByRole("button", { name: "Save" }));

    const shown = await opened();
    expect(
      await shown.findByText(/^Ended on 15 Jun 2026 by Sanne Visser/),
    ).toBeVisible();
    expect(
      shown.getByText(/10 Jun 2026 – 15 Jun 2026 \(morning\)/),
    ).toBeVisible();
    expect(shown.getByText(/3.5 days/)).toBeVisible();
  });

  it("can't be ended inside or past Leave it runs into, saying why", async () => {
    const inigo = worker("Íñigo Fernández");
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH00000000000000000000K2",
        workerId: inigo.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2026-06-12",
        lastDay: "2026-06-12",
        createdBy: { id: "auth0|alice", name: "Alice", email: "a@b.c" },
        updatedBy: { id: "auth0|alice", name: "Alice", email: "a@b.c" },
      })
      .execute();
    const absence = await openFor(inigo, "2026-06-10");
    renderAt(`/my-time-off/2026?timeoff=${absence.id}`, data, ownerOf(inigo));

    fireEvent.click((await opened()).getByRole("button", { name: "End it" }));
    const ending = within(
      await screen.findByRole("form", { name: "End Absence" }),
    );
    fireEvent.click(ending.getByRole("button", { name: "Save" }));

    expect(
      await ending.findByText(
        "It can’t end inside or after your Annual leave, 12 Jun 2026 (Approved): end it before then, or ask an Approver to cancel or cut that.",
      ),
    ).toBeVisible();
  });
});

describe("the Start date and the Leaving date", () => {
  it("can't pick days after the Leaving date, and says in words of Time off standing after it", async () => {
    // Kenji leaves on 31 March 2027; Leave from before it was set stays.
    const id = "01KH0000000000000000000K01";
    await owner
      .insertInto("timeOff")
      .values({
        id,
        workerId: kenji.id,
        typeId: annual.id,
        state: "approved",
        firstDay: "2027-04-05",
        lastDay: "2027-04-07",
        createdBy: tendaiUser,
        updatedBy: tendaiUser,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values(
        ["2027-04-05", "2027-04-06", "2027-04-07"].map((date) => ({
          timeOffId: id,
          date,
          amount: "1",
          minutes: 480,
        })),
      )
      .execute();
    renderAt("/my-time-off/2027", data, {
      ...ownerOf(kenji),
      today: "2026-06-15",
    });
    await months();

    expect(
      within(
        screen.getByRole("region", { name: "Outside employment" }),
      ).getByText(
        "Leaving 31 Mar 2027: 3 days of Approved Annual leave fall after it.",
      ),
    ).toBeVisible();
    expect(
      screen.getByLabelText(
        "Thursday 1 April 2027: Working day, 8 hours, after the Leaving date",
      ),
    ).toBeDisabled();
    // Time off held whole still opens.
    expect(dayButton("Monday 5 April 2027")).toBeEnabled();
  });

  it("says in words of leave for an Arrival standing after the Leaving date, in its unit", async () => {
    // Rodrigo asks for two weeks of Placement leave, then a Leaving date
    // in the middle of it is set.
    const rodrigo = worker("Rodrigo Benítez");
    const paraguay = await policies.addPolicy({
      country: "PY",
      region: null,
      accountId: null,
    });
    if (!paraguay.ok) throw new Error("Paraguay's Policy wasn't added");
    const placement = await policies.addType({
      name: "Placement leave",
      family: "leave",
    });
    if (!placement.ok) throw new Error("Placement leave was refused");
    await policies.setPolicyType(
      paraguay.value.id,
      placement.value.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      setUpDay,
    );
    const asked = await timeOff.addTimeOff(
      {
        workerId: rodrigo.id,
        typeId: placement.value.id,
        firstDay: "2026-08-03",
        lastDay: "2026-08-21",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: {
          kind: "placement",
          children: 1,
          expectedDate: "2026-08-03",
        },
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    await owner
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-08-09" })
      .where("id", "=", rodrigo.id)
      .execute();
    try {
      renderAt("/my-time-off/2026", data, {
        ...ownerOf(rodrigo),
        today: "2026-06-15",
      });
      await months();

      expect(
        screen.getByRole("region", { name: "Outside employment" }),
      ).toHaveTextContent(
        "Leaving 9 Aug 2026: 1 week 5 days of Requested Placement leave fall after it.",
      );
    } finally {
      await owner
        .updateTable("workerCopies")
        .set({ leavingDate: null })
        .where("id", "=", rodrigo.id)
        .execute();
    }
  });

  it("can't pick days before the Start date, and pro-rates the Balance from it", async () => {
    const moussa = worker("Moussa Ndiaye");
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(moussa),
      today: "2026-06-15",
    });
    await months();

    expect(
      screen.getByLabelText(
        "Friday 10 April 2026: Working day, 8 hours, before the Start date",
      ),
    ).toBeDisabled();
    expect(dayButton("Monday 13 April 2026")).toBeEnabled();
    expect(
      screen.queryByRole("region", { name: "Outside employment" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("region", { name: "Balances" })).getByRole(
        "button",
        { name: /Annual leave/ },
      ),
    );
    expect(
      await screen.findByText(/^The Start date, 13 Apr 2026, leaves 263/),
    ).toBeVisible();
  });
});

describe("asking for leave for an Arrival", () => {
  const grace = worker("Grace Nakato");
  const graceUser = {
    id: "auth0|grace",
    name: "Grace Nakato",
    email: grace.email,
  };
  let maternity: { id: string };
  let arrivalId: string;

  beforeAll(async () => {
    const uganda = await policies.addPolicy({
      country: "UG",
      region: null,
      accountId: null,
    });
    if (!uganda.ok) throw new Error("Uganda's Policy wasn't added");
    const added = await policies.addType({
      name: "Maternity leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Maternity leave was refused");
    maternity = added.value;
    await policies.setPolicyType(
      uganda.value.id,
      maternity.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      setUpDay,
    );
    // Her first Maternity leave, asked for in June, makes the Arrival.
    const first = await createTimeOffData(
      db,
      graceUser,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: grace.id,
        typeId: maternity.id,
        firstDay: "2026-09-21",
        lastDay: "2026-10-04",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-10-05" },
      },
      "2026-06-15",
    );
    if (!first.ok) throw new Error(`Refused: ${JSON.stringify(first)}`);
    arrivalId = first.value.arrivalId!;
  });

  it("asks which Arrival, takes a number of weeks, and says what it counts, what that leaves and the last day to take it", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(grace));

    // Monday 5 to Saturday 10 October: no whole number of weeks.
    const asking = await pick(
      "Monday 5 October 2026",
      "Saturday 10 October 2026",
    );
    await chooseOption(asking, "Type", /^Maternity leave \(in /);
    const which = asking.getByRole("radiogroup", { name: "Which Arrival?" });
    expect(
      within(which).getByRole("radio", { name: "Birth, due 5 Oct 2026" }),
    ).toBeChecked();
    expect(
      within(which).getByRole("radio", { name: "A new one" }),
    ).not.toBeChecked();
    expect(asking.queryByLabelText("Half days")).not.toBeInTheDocument();
    expect(asking.getByLabelText("Weeks")).toHaveValue(null);

    const counts = asking.getByRole("region", { name: "What it counts" });
    await waitFor(() =>
      expect(counts).toHaveTextContent(
        "Counts 6 days, weekends and Holidays included",
      ),
    );
    expect(counts).toHaveTextContent(
      "Leaves 11 weeks 1 day of 14 weeks, to take by 4 Oct 2027.",
    );
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    await screen.findByLabelText(
      "Saturday 10 October 2026: Weekend, Maternity leave (Requested)",
    );
    const arrivals = await timeOff.arrivals(grace.id, "2026-06-15");
    expect(arrivals).toEqual([
      expect.objectContaining({
        id: arrivalId,
        types: [expect.objectContaining({ counted: 20 })],
      }),
    ]);
  });

  it("fills in the last day from a number of weeks", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(grace));

    const asking = await pick(
      "Monday 12 October 2026",
      "Monday 12 October 2026",
    );
    await chooseOption(asking, "Type", /^Maternity leave \(in /);
    fireEvent.change(asking.getByLabelText("Weeks"), {
      target: { value: "2" },
    });

    expect(asking.getByLabelText("Last day")).toHaveTextContent("25 Oct 2026");
    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 2 weeks");
  });

  it("refuses days outside the Window, saying its dates", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(grace));

    const asking = await pick(
      "Monday 31 August 2026",
      "Sunday 6 September 2026",
    );
    await chooseOption(asking, "Type", /^Maternity leave \(in /);

    expect(
      asking.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent(
      "Maternity leave for this Arrival can be taken from 7 Sep 2026 to 4 Oct 2027. Start on 7 Sep 2026 or later.",
    );
    expect(
      asking.getByRole("button", { name: "Request Leave" }),
    ).toBeDisabled();
  });

  it("takes a new one's kind, expected date and children, saying who will see it", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(grace));

    const asking = await pick(
      "Monday 16 November 2026",
      "Monday 16 November 2026",
    );
    await chooseOption(asking, "Type", /^Maternity leave \(in /);
    fireEvent.click(asking.getByRole("radio", { name: "A new one" }));

    expect(asking.getByRole("radio", { name: "Birth" })).toBeChecked();
    expect(asking.getByLabelText("Due date")).toBeInTheDocument();
    expect(asking.getByLabelText("How many children")).toHaveValue(1);
    expect(
      asking.getByText(/All your Approvers will see this Arrival/),
    ).toHaveTextContent(
      "All your Approvers will see this Arrival: its kind, dates and how many children. That’s your Account Owner, Workforce managers and HR managers, any HR team members who cover you, and our Administrators. Nobody else will.",
    );
    fireEvent.click(
      asking.getByRole("radio", {
        name: "Placement",
        description: "Adoption, or fostering to adopt",
      }),
    );
    expect(asking.getByLabelText("Expected date")).toBeInTheDocument();
  });
});

describe("a forecast with leave for an Arrival", () => {
  it("includes the Annual leave the year's Adoption leave would newly protect at its end", async () => {
    // Cameroon's Annual leave carries 5 days, and Adoption leave, counted
    // per Arrival in weeks, protects it for 12 months.
    const brice = worker("Brice Ngono");
    const cameroon = await policies.addPolicy({
      country: "CM",
      region: null,
      accountId: null,
    });
    if (!cameroon.ok) throw new Error("Cameroon's Policy wasn't added");
    const adoption = await policies.addType({
      name: "Adoption leave",
      family: "leave",
    });
    if (!adoption.ok) throw new Error("Adoption leave was refused");
    await policies.setPolicyType(
      cameroon.value.id,
      adoption.value.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      setUpDay,
    );
    await policies.setPolicyType(
      cameroon.value.id,
      annual.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [{ typeId: adoption.value.id, expiryMonths: 12 }],
          },
        },
      },
      setUpDay,
    );
    // Monday 7 to Sunday 20 September: 2 weeks, 10 Working days.
    const asked = await timeOff.addTimeOff(
      {
        workerId: brice.id,
        typeId: adoption.value.id,
        firstDay: "2026-09-07",
        lastDay: "2026-09-20",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: {
          kind: "placement",
          children: 1,
          expectedDate: "2026-09-07",
        },
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(brice),
      today: "2026-10-01",
    });

    const balances = within(
      await screen.findByRole("region", { name: "Balances" }),
    );
    // 25 left: 10 newly protected, then 5 carried by the cap.
    expect(
      balances.getByText(
        "10 Protected days will carry over · 5 days will carry over · 10 days will lapse",
      ),
    ).toBeVisible();
  });
});

describe("Balances with Protected days", () => {
  /** The Annual leave card, once it shows. */
  const card = async () =>
    within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Annual leave")
        .closest("li")!,
    );
  // 5 days carried to use by 31 March, 3 kept for Sickness passing
  // through to use by 30 June, and 20 newly kept for Sickness to use by
  // 31 December 2027; Time off on 19 and 20 January uses 2 carried days.
  const robert = worker("Robert Fugui");

  beforeAll(async () => {
    await carriedInto2026(robert.id, "01KH000000000000000000PR01", {
      days: 5,
      leftOver: 28,
    });
    const { id: sicknessId } = await owner
      .selectFrom("types")
      .select("id")
      .where("name", "=", "Sickness")
      .executeTakeFirstOrThrow();
    await owner
      .updateTable("carryOvers")
      .set({ protectedDays: "23" })
      .where("id", "=", "01KH000000000000000000PR01")
      .execute();
    await owner
      .insertInto("carryOverProtectedDays")
      .values([
        {
          id: "01KH000000000000000000PR02",
          carryOverId: "01KH000000000000000000PR01",
          carriedFrom: "2025-01-01",
          protectorTypeId: sicknessId,
          passing: true,
          expiryMonths: 18,
          useBy: "2026-06-30",
          days: "3",
        },
        {
          id: "01KH000000000000000000PR03",
          carryOverId: "01KH000000000000000000PR01",
          carriedFrom: "2025-01-01",
          protectorTypeId: sicknessId,
          passing: false,
          expiryMonths: 24,
          useBy: "2027-12-31",
          covered: "40",
          coveredInWeeks: "0",
          days: "20",
        },
      ])
      .execute();
    await recorded(robert.id, "01KH000000000000000000PR04", [
      "2026-01-19",
      "2026-01-20",
    ]);
  });

  it("has a row for each part, in the order they're used, with its reason and use-by date", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(robert),
      today: "2026-02-09",
    });

    const balance = await card();
    expect(balance.getByText("51 days left")).toBeVisible();
    expect(balance.getByText("of 53 days")).toBeVisible();
    const labels = balance
      .getAllByText(
        /^(Carried from 2025|This year’s|Protected by Sickness, from 2025)$/,
      )
      .map((label) => label.textContent);
    expect(labels).toEqual([
      "Carried from 2025",
      "Protected by Sickness, from 2025",
      "This year’s",
      "Protected by Sickness, from 2025",
    ]);
    expect(balance.getByText("3 of 5 left")).toBeVisible();
    expect(balance.getByText("use by 30 Jun 2026")).toBeVisible();
    expect(balance.getByText("25 of 25 left")).toBeVisible();
    expect(balance.getByText("20 of 20 left")).toBeVisible();
    expect(balance.getByText("use by 31 Dec 2027")).toBeVisible();
  });

  it("forecasts the year's end with the Protected days that outlast it, leaving out those that lapsed", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(robert),
      today: "2026-10-01",
    });

    const balance = await card();
    // 3 carried and 3 Protected days unused lapsed: 45 left.
    expect(balance.getByText("45 days left")).toBeVisible();
    expect(
      balance.getByText(
        "20 Protected days will carry over · 25 days will lapse",
      ),
    ).toBeVisible();
  });
});

describe("Balances with days carried that outlast the year", () => {
  /** The Annual leave card, once it shows. */
  const card = async () =>
    within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Annual leave")
        .closest("li")!,
    );
  // 5 days carried for 18 months, to use by 30 Jun 2027 (ADR 0088); Time
  // off on 19 and 20 January uses 2 of the year's own.
  const catalina = worker("Catalina Muñoz");

  beforeAll(async () => {
    await carriedInto2026(catalina.id, "01KH000000000000000000TX01", {
      days: 5,
      expiryMonths: 18,
    });
    await recorded(catalina.id, "01KH000000000000000000TX02", [
      "2026-01-19",
      "2026-01-20",
    ]);
  });

  /** Asserts the card has This year's row, then the carried days' own. */
  async function expectOutlastingRow() {
    const balance = await card();
    expect(balance.getByText("28 days left")).toBeVisible();
    const labels = balance
      .getAllByText(/^(Carried from \d{4}|This year’s)$/)
      .map((label) => label.textContent);
    expect(labels).toEqual(["This year’s", "Carried from 2025"]);
    expect(balance.getByText("23 of 25 left")).toBeVisible();
    expect(balance.getByText("5 of 5 left")).toBeVisible();
    expect(balance.getByText("use by 30 Jun 2027")).toBeVisible();
  }

  it("are a row after This year's, with what's left and its use-by date, used last", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(catalina),
      today: "2026-02-09",
    });

    await expectOutlastingRow();
  });

  it("show the same on the Worker's page in Team", async () => {
    renderAt(`/team/${catalina.id}/2026`, data, {
      email: "approver@example.com",
      grants: {
        [`worker:${catalina.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as Grants,
      policies,
      timeOff,
      today: "2026-02-09",
    });

    await expectOutlastingRow();
  });
});

describe("Balances with days carried from more than one year", () => {
  /** The Annual leave card, once it shows. */
  const card = async () =>
    within(
      within(await screen.findByRole("region", { name: "Balances" }))
        .getByText("Annual leave")
        .closest("li")!,
    );
  // 5 days carried out of 2025 for 18 months, to use by 30 Jun 2027, and
  // 3 carried out of 2024 passing through with them (ADR 0088), to use by
  // 30 June 2026; Time off on 19 and 20 January uses 2 of 2024's.
  const sofia = worker("Sofía Morales");

  beforeAll(async () => {
    await carriedInto2026(sofia.id, "01KH000000000000000000PT01", {
      days: 5,
      leftOver: 8,
      expiryMonths: 18,
    });
    await owner
      .updateTable("carryOvers")
      .set({ protectedDays: "3" })
      .where("id", "=", "01KH000000000000000000PT01")
      .execute();
    await owner
      .insertInto("carryOverProtectedDays")
      .values({
        id: "01KH000000000000000000PT02",
        carryOverId: "01KH000000000000000000PT01",
        protectorTypeId: null,
        passing: true,
        carriedFrom: "2024-01-01",
        expiryMonths: 18,
        useBy: "2026-06-30",
        days: "3",
      })
      .execute();
    await recorded(sofia.id, "01KH000000000000000000PT03", [
      "2026-01-19",
      "2026-01-20",
    ]);
  });

  /** Asserts the card has a row for each year's, labelled by it, in the order they're used. */
  async function expectRowsByYear() {
    const balance = await card();
    expect(balance.getByText("31 days left")).toBeVisible();
    expect(balance.getByText("of 33 days")).toBeVisible();
    const labels = balance
      .getAllByText(/^(Carried from \d{4}|This year’s)$/)
      .map((label) => label.textContent);
    expect(labels).toEqual([
      "Carried from 2024",
      "This year’s",
      "Carried from 2025",
    ]);
    expect(balance.getByText("1 of 3 left")).toBeVisible();
    expect(balance.getByText("use by 30 Jun 2026")).toBeVisible();
    expect(balance.getByText("25 of 25 left")).toBeVisible();
    expect(balance.getByText("5 of 5 left")).toBeVisible();
    expect(balance.getByText("use by 30 Jun 2027")).toBeVisible();
  }

  it("have a row for each year's, labelled by it, the headline their total", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(sofia),
      today: "2026-02-09",
    });

    await expectRowsByYear();
  });

  it("show the same on the Worker's page in Team", async () => {
    renderAt(`/team/${sofia.id}/2026`, data, {
      email: "approver@example.com",
      grants: {
        [`worker:${sofia.id}`]: [
          "can_view",
          "account_approver",
          "can_manage_time",
          "can_decide_time",
        ],
      } as Grants,
      policies,
      timeOff,
      today: "2026-02-09",
    });

    await expectRowsByYear();
  });
});

describe("an Arrival's cards", () => {
  const sita = worker("Sita Gurung");
  const sitaUser = { id: "auth0|sita", name: "Sita Gurung", email: sita.email };

  beforeAll(async () => {
    const nepal = await policies.addPolicy({
      country: "NP",
      region: null,
      accountId: null,
    });
    if (!nepal.ok) throw new Error("Nepal's Policy wasn't added");
    const perArrival = async (name: string, mostBlocks: number | null) => {
      const added = await policies.addType({ name, family: "leave" });
      if (!added.ok) throw new Error(`${name} was refused`);
      await policies.setPolicyType(
        nepal.value.id,
        added.value.id,
        {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "arrival",
            unit: "weeks",
            allowance: 2,
            allowanceForSeveral: null,
            window: {
              opensWeeksBefore: 0,
              closes: { count: 8, unit: "weeks" },
            },
            mostBlocks,
          },
        },
        setUpDay,
      );
      return added.value;
    };
    const paternity = await perArrival("Paternity leave", 1);
    await perArrival("Shared parental leave", null);
    // A week of Paternity leave asked for from Monday 7 September 2026.
    const asked = await createTimeOffData(
      db,
      sitaUser,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: sita.id,
        typeId: paternity.id,
        firstDay: "2026-09-07",
        lastDay: "2026-09-13",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-09-07" },
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
  });

  it("shows one beside the Balances for each Type asked for, with what's left and the last day to take it", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sita));

    const balances = await screen.findByRole("region", { name: "Balances" });
    const card = within(balances).getByRole("listitem", {
      name: "Paternity leave, Birth, due 7 Sep 2026",
    });
    expect(card).toHaveTextContent("1 week left of 2 weeks");
    expect(card).toHaveTextContent(
      "Birth, due 7 Sep 2026 · take it by 1 Nov 2026",
    );
    expect(card).toHaveTextContent(
      "0 weeks taken · 0 weeks booked · 1 week awaiting a decision",
    );
    expect(
      within(balances).queryByRole("listitem", {
        name: /^Shared parental leave/,
      }),
    ).not.toBeInTheDocument();
  });

  it("warns, before it's sent, of going over and of a Block past the most, and still sends it", async () => {
    renderAt("/my-time-off/2026", data, ownerOf(sita));

    // Two weeks from Monday 21 September: Working days since the first.
    const asking = await pick(
      "Monday 21 September 2026",
      "Sunday 4 October 2026",
    );
    await chooseOption(asking, "Type", /^Paternity leave \(in /);
    const counts = asking.getByRole("region", { name: "What it counts" });
    await waitFor(() => expect(counts).toHaveTextContent("Counts 2 weeks"));
    expect(
      within(counts).getByText(
        "That’s 1 week more than the 2 weeks for this Arrival, to take by 1 Nov 2026.",
      ),
    ).toHaveClass("text-warning-text");
    expect(
      within(counts).getByText(
        "That makes 2 Blocks of Paternity leave, and the Policy expects one.",
      ),
    ).toHaveClass("text-warning-text");
    expect(asking.getByRole("button", { name: "Request Leave" })).toBeEnabled();
  });

  it("adds an Adjustment to the card and the form, saying it with its reason", async () => {
    const [arrival] = await createTimeOffData(
      db,
      sitaUser,
      memoryPublisher(),
    ).arrivals(sita.id, "2026-06-15");
    const made = await createEntitlementsData(
      db,
      { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
      memoryPublisher(),
    ).addArrivalAdjustment({
      workerId: sita.id,
      arrivalId: arrival!.id,
      typeId: arrival!.types[0]!.typeId,
      amount: 14,
      extension: 14,
      reason: "Born early",
    });
    if (!made.ok) throw new Error(`Refused: ${made.failure}`);
    renderAt("/my-time-off/2026", data, ownerOf(sita));

    const balances = await screen.findByRole("region", { name: "Balances" });
    const card = within(balances).getByRole("listitem", {
      name: "Paternity leave, Birth, due 7 Sep 2026",
    });
    expect(card).toHaveTextContent("3 weeks left of 4 weeks");
    expect(card).toHaveTextContent("take it by 15 Nov 2026");
    expect(card).toHaveTextContent(
      "Added 2 weeks and extended by 2 weeks: “Born early”.",
    );

    // Past the close the Policy gave, inside the one extended.
    const asking = await pick(
      "Monday 2 November 2026",
      "Sunday 8 November 2026",
    );
    await chooseOption(asking, "Type", /^Paternity leave \(in /);
    const counts = asking.getByRole("region", { name: "What it counts" });
    await waitFor(() =>
      expect(counts).toHaveTextContent(
        "Leaves 2 weeks of 4 weeks, to take by 15 Nov 2026.",
      ),
    );
  });
});

describe("putting an Arrival right", () => {
  const neema = worker("Neema Mushi");
  const nimal = worker("Nimal Perera");
  const userOf = (w: { name: string; email: string }) => ({
    id: `auth0|${w.name}`,
    name: w.name,
    email: w.email,
  });
  let maternity: { id: string };
  /** A Birth due 6 Jul 2026, and two weeks of leave from 22 June. */
  const withArrival = async (w: typeof neema) => {
    const asked = await createTimeOffData(
      db,
      userOf(w),
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: w.id,
        typeId: maternity.id,
        firstDay: "2026-06-22",
        lastDay: "2026-07-05",
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: "2026-07-06" },
      },
      "2026-06-15",
    );
    if (!asked.ok) throw new Error(`Refused: ${JSON.stringify(asked)}`);
    return asked.value;
  };
  let neemas: { id: string; arrivalId: string | null };
  let nimals: { id: string; arrivalId: string | null };

  beforeAll(async () => {
    const added = await policies.addType({
      name: "Birth leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Birth leave was refused");
    maternity = added.value;
    for (const country of ["TZ", "LK"] as const) {
      const policy = await policies.addPolicy({
        country,
        region: null,
        accountId: null,
      });
      if (!policy.ok) throw new Error(`${country}'s Policy wasn't added`);
      await policies.setPolicyType(
        policy.value.id,
        maternity.id,
        {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "arrival",
            unit: "weeks",
            allowance: 14,
            allowanceForSeveral: null,
            window: {
              opensWeeksBefore: 4,
              closes: { count: 1, unit: "years" },
            },
            mostBlocks: null,
          },
        },
        setUpDay,
      );
    }
    neemas = await withArrival(neema);
    nimals = await withArrival(nimal);
  });

  const card = async (name: RegExp) =>
    within(await screen.findByRole("region", { name: "Balances" })).getByRole(
      "listitem",
      { name },
    );

  it("puts the date of birth in from its first card, saying what it does, and then only an Approver can change it", async () => {
    renderAt("/my-time-off/2026", data, {
      ...ownerOf(neema),
      today: "2026-07-10",
    });

    fireEvent.click(
      within(await card(/^Birth leave, Birth, due 6 Jul 2026$/)).getByRole(
        "button",
        { name: "Add date of birth" },
      ),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Add date of birth",
    });
    await pickDate(
      within(dialog).getByLabelText("Date of birth"),
      "2026-07-08",
    );
    const does = within(dialog).getByRole("region", { name: "What it does" });
    expect(does).toHaveTextContent(
      "Birth leave may then be taken from 8 Jun 2026 to 7 Jul 2027.",
    );
    expect(does).toHaveTextContent(
      "Once it’s saved, only an Approver can change it.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await dialogClosed();
    const born = await screen.findByRole("listitem", {
      name: "Birth leave, Birth, 8 Jul 2026",
    });
    expect(born).toHaveTextContent("Birth, 8 Jul 2026 · take it by 7 Jul 2027");
    expect(
      within(born).queryByRole("button", { name: "Add date of birth" }),
    ).not.toBeInTheDocument();
    expect(
      within(born).queryByRole("button", { name: "Edit Arrival" }),
    ).not.toBeInTheDocument();

    // Its History, by whom, but no more editing.
    fireEvent.click(
      within(born).getByRole("button", { name: "Arrival History" }),
    );
    const opened = await screen.findByRole("dialog", { name: "Arrival" });
    expect(
      within(opened).getByRole("region", { name: "History" }),
    ).toHaveTextContent(/Date of birth put in as 8 Jul 2026 by Sanne Visser/);
    expect(
      within(opened).queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("edits it from its Leave, saying what falls outside a moved Window, which stays and is said on the page", async () => {
    renderAt(`/my-time-off/2026?timeoff=${nimals.id}`, data, ownerOf(nimal));

    const leave = await screen.findByRole("dialog", { name: "Time off" });
    fireEvent.click(
      within(leave).getByRole("button", { name: "Edit Arrival" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Edit Arrival" });
    await pickDate(within(dialog).getByLabelText("Due date"), "2026-09-14");
    const does = within(dialog).getByRole("region", { name: "What it does" });
    expect(does).toHaveTextContent(
      "Birth leave may then be taken from 17 Aug 2026 to 13 Sep 2027.",
    );
    expect(does).toHaveTextContent(
      "2 weeks of Birth leave are before 17 Aug 2026, when it may start. They stay and keep counting unless someone changes their dates.",
    );
    expect(does).not.toHaveTextContent("only an Approver");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("region", {
        name: "Outside an Arrival’s Window",
      }),
    ).toHaveTextContent(
      "Birth, due 14 Sep 2026: 2 weeks of Birth leave are before 17 Aug 2026, when it may start.",
    );
    expect(
      await card(/^Birth leave, Birth, due 14 Sep 2026$/),
    ).toHaveTextContent("12 weeks left of 14 weeks");
  });

  it("shows one no longer shown in “Which Arrival?”, with its details to put right, saved with the request", async () => {
    await timeOff.cancelOwnTimeOff(
      { id: neemas.id, workerId: neema.id },
      "2026-06-15",
    );
    // Its date taken away again by an Approver, so Neema may edit it.
    await createTimeOffData(db, tendaiUser, memoryPublisher()).editArrival(
      {
        id: neemas.arrivalId!,
        workerId: neema.id,
        kind: "birth",
        children: 1,
        expectedDate: "2026-07-06",
        actualDate: null,
      },
      "approver",
      "2026-06-15",
    );
    renderAt("/my-time-off/2026", data, ownerOf(neema));

    const asking = await pick("Monday 3 August 2026", "Sunday 9 August 2026");
    await chooseOption(asking, "Type", /^Birth leave \(in /);
    fireEvent.click(
      asking.getByRole("radio", { name: /^Birth, due 6 Jul 2026/ }),
    );
    expect(asking.getByLabelText("Due date")).toHaveTextContent("6 Jul 2026");
    fireEvent.change(asking.getByLabelText("How many children"), {
      target: { value: "2" },
    });
    fireEvent.click(asking.getByRole("button", { name: "Request Leave" }));

    await dialogClosed();
    expect(
      await screen.findByRole("listitem", {
        name: "Birth leave, Birth of twins, due 6 Jul 2026",
      }),
    ).toBeInTheDocument();
  });
});
