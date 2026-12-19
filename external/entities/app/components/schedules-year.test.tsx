import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type { Calendar } from "../lib/schedules/schedule";

import {
  tones,
  type CalendarParty,
  type CalendarPeriod,
} from "../lib/schedules/calendar";
import { SchedulesYear } from "./schedules-year";

// An invented calendar: Fri 25 Dec 2026 is Christmas in GB and Ireland;
// Mon 30 Nov St Andrew's Day in Scotland alone; Mon 28 Dec Boxing Day
// (observed) in GB alone.
const calendar: Calendar = {
  workingWeeks: [],
  countryYears: [
    {
      country: "GB",
      year: 2026,
      holidays: [
        { name: "St Andrew’s Day", date: "2026-11-30", regions: ["GB-SCT"] },
        { name: "Christmas Day", date: "2026-12-25", regions: [] },
        {
          name: "Boxing Day",
          date: "2026-12-26",
          observed: "2026-12-28",
          regions: [],
        },
      ],
    },
    {
      country: "IE",
      year: 2026,
      holidays: [{ name: "Christmas Day", date: "2026-12-25", regions: [] }],
    },
  ],
};

const parties: CalendarParty[] = [
  {
    party: "legalEntity",
    id: "le",
    name: "Acme Construction (Scotland) Ltd",
    country: "GB",
    region: "GB-SCT",
  },
  {
    party: "account",
    id: "ac",
    name: "Acme Construction",
    country: "GB",
    region: null,
  },
  {
    party: "payrollProvider",
    id: "pp",
    name: "Liffey Payroll Ltd",
    country: "IE",
    region: null,
  },
];

/** The Regular cycle, and a Supplementary cycle, as the calendars tag them. */
const regular = { name: "Regular", swatch: "bg-indigo-600" };
const bonus = { name: "Quarterly bonus", swatch: "bg-orange-500" };

/** Nov 2026 Out of date, Dec 2026 Live, Jan 2027 a Draft, Feb none. */
const periods: CalendarPeriod[] = [
  {
    first: "2026-11-01",
    key: "regular/2026-11-01",
    cycle: regular,
    label: "Nov 2026",
    status: { kind: "draft", replaces: 1, outOfDate: true },
    dates: [
      { milestone: "Funding", on: "2026-11-26" },
      { milestone: "Pay date", on: "2026-11-30", payDate: true },
    ],
  },
  {
    first: "2026-12-01",
    key: "regular/2026-12-01",
    cycle: regular,
    label: "Dec 2026",
    status: { kind: "live", number: 1 },
    dates: [
      { milestone: "Funding", on: "2026-12-29" },
      { milestone: "Pay date", on: "2026-12-31", payDate: true },
    ],
  },
  {
    first: "2027-01-01",
    key: "regular/2027-01-01",
    cycle: regular,
    label: "Jan 2027",
    status: { kind: "draft" },
    dates: [
      { milestone: "Funding", on: "2027-01-27" },
      { milestone: "Pay date", on: "2027-01-29", payDate: true },
    ],
  },
  {
    first: "2027-02-01",
    key: "regular/2027-02-01",
    cycle: regular,
    label: "Feb 2027",
    status: { kind: "none" },
    dates: [],
  },
];

function renderYear(props: Partial<Parameters<typeof SchedulesYear>[0]> = {}) {
  const onPeriod = vi.fn();
  // The year shown is the Schedules tab's to keep: here, a page's.
  function Page() {
    const [year, setYear] = useState(2026);
    return (
      <SchedulesYear
        parties={parties}
        calendar={calendar}
        periods={periods}
        span={{ from: "2026-11-01", to: "2027-12-01" }}
        today="2026-12-11"
        year={year}
        onYear={setYear}
        onPeriod={onPeriod}
        {...props}
      />
    );
  }
  render(<Page />);
  return { onPeriod };
}

/** The year shown's day `label`, e.g. `Fri 25 Dec 2026`. */
const day = (label: string) => screen.getByRole("button", { name: label });

/** The month `label` of the year shown, e.g. `December 2026`. */
const month = (label: string) => screen.getByRole("group", { name: label });

/** The Parties whose colours underline the day `label`. */
const underlines = (label: string) =>
  [...day(label).querySelectorAll("[data-underline]")].map((line) =>
    line.getAttribute("data-underline"),
  );

/** The tooltip `trigger` shows once focused; closed again after. */
async function tooltipOf(trigger: Element) {
  return (await openTooltip(trigger)).text;
}

/** The colour of the tooltip `trigger` shows, as `TooltipContent` marks it. */
async function tooltipColourOf(trigger: Element) {
  return (await openTooltip(trigger)).colour;
}

async function openTooltip(trigger: Element) {
  fireEvent.focus(trigger);
  const tooltip = await screen.findByRole("tooltip");
  const text = tooltip.textContent;
  const colour = document
    .querySelector("[data-slot=tooltip-content]")!
    .getAttribute("data-colour");
  await act(async () => {
    fireEvent.blur(trigger);
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
  return { text, colour };
}

describe("the Year calendar", () => {
  it("shows today's year as twelve months, with a button per year of its span", () => {
    renderYear();
    const years = screen.getByRole("group", { name: "Year" });
    expect(
      within(years)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["2026", "2027"]);
    expect(within(years).getByRole("button", { name: "2026" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(month("January 2026")).toBeInTheDocument();
    expect(month("December 2026")).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: /^\w+ 2026$/ })).toHaveLength(
      12,
    );
    expect(within(month("February 2026")).getAllByRole("button")).toHaveLength(
      28,
    );

    fireEvent.click(within(years).getByRole("button", { name: "2027" }));
    expect(month("January 2027")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "January 2026" })).toBeNull();
  });

  it("marks a Pay date, bold, and other Milestones, in the Month calendar's chip colours by status", () => {
    renderYear();
    expect(day("Thu 31 Dec 2026")).toHaveAttribute("data-mark", "pay-date");
    expect(day("Thu 31 Dec 2026")).toHaveAttribute("data-tone", "live");
    expect(day("Thu 31 Dec 2026")).toHaveClass(
      "font-semibold",
      ...tones.live.chip.split(" "),
    );
    expect(day("Tue 29 Dec 2026")).toHaveAttribute("data-mark", "milestone");
    expect(day("Tue 29 Dec 2026")).toHaveAttribute("data-tone", "live");
    expect(day("Tue 29 Dec 2026")).toHaveClass(...tones.live.chip.split(" "));
    expect(day("Tue 29 Dec 2026")).not.toHaveClass("font-semibold");
    expect(day("Thu 26 Nov 2026")).toHaveAttribute("data-mark", "milestone");
    expect(day("Thu 26 Nov 2026")).toHaveAttribute("data-tone", "out-of-date");
    expect(day("Thu 26 Nov 2026")).toHaveClass(
      ...tones["out-of-date"].chip.split(" "),
    );
    expect(day("Wed 30 Dec 2026")).not.toHaveAttribute("data-mark");

    fireEvent.click(screen.getByRole("button", { name: "2027" }));
    expect(day("Fri 29 Jan 2027")).toHaveAttribute("data-mark", "pay-date");
    expect(day("Fri 29 Jan 2027")).toHaveAttribute("data-tone", "draft");
    expect(day("Fri 29 Jan 2027")).toHaveClass(...tones.draft.chip.split(" "));
  });

  it("fades the Drafts not chosen", () => {
    renderYear({
      periods: [periods[1]!, { ...periods[2]!, unchosen: true }],
    });
    expect(day("Thu 31 Dec 2026")).not.toHaveAttribute("data-faded");
    fireEvent.click(screen.getByRole("button", { name: "2027" }));
    expect(day("Fri 29 Jan 2027")).toHaveAttribute("data-faded");
  });

  it("rings the Live date a replacing Draft moves, dashed, when nothing else is on it", () => {
    renderYear({
      periods: [
        {
          first: "2026-12-01",
          key: "regular/2026-12-01",
          cycle: regular,
          label: "Dec 2026",
          status: { kind: "draft", replaces: 1 },
          dates: [
            { milestone: "Funding", on: "2026-12-24", live: "2026-12-29" },
          ],
        },
      ],
    });
    expect(day("Thu 24 Dec 2026")).toHaveAttribute("data-mark", "milestone");
    expect(day("Tue 29 Dec 2026")).toHaveAttribute("data-mark", "ghost");
  });

  it("underlines a Holiday in the colours of the Parties keeping it", () => {
    renderYear();
    expect(underlines("Fri 25 Dec 2026")).toEqual([
      "legalEntity",
      "account",
      "payrollProvider",
    ]);
    expect(underlines("Mon 28 Dec 2026")).toEqual(["legalEntity", "account"]);
    expect(underlines("Mon 30 Nov 2026")).toEqual(["legalEntity"]);
    expect(underlines("Tue 29 Dec 2026")).toEqual([]);
  });

  it("leaves a Party's Holidays out when it's toggled off", () => {
    renderYear();
    const toggles = screen.getByRole("group", { name: "Holidays of" });
    fireEvent.click(within(toggles).getByRole("button", { name: /Legal/ }));
    expect(
      within(toggles).getByRole("button", { name: /Legal entity/ }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(underlines("Fri 25 Dec 2026")).toEqual([
      "account",
      "payrollProvider",
    ]);
    expect(underlines("Mon 30 Nov 2026")).toEqual([]);
  });

  it("says in a tooltip everything on a day", async () => {
    renderYear();
    const text = await tooltipOf(day("Mon 30 Nov 2026"));
    expect(text).toContain("St Andrew’s Day: Legal entity");
    expect(text).toContain("Pay date · Regular Nov 2026");
  });

  it("colours a day's tooltip by its Schedule's status, as the Month calendar's are", async () => {
    renderYear();
    expect(await tooltipColourOf(day("Mon 30 Nov 2026"))).toBe("red");
    expect(await tooltipColourOf(day("Thu 31 Dec 2026"))).toBe("green");
    fireEvent.click(screen.getByRole("button", { name: "2027" }));
    expect(await tooltipColourOf(day("Fri 29 Jan 2027"))).toBe("amber");
  });

  it("lists under each month the Pay periods starting in it, with their status", () => {
    const { onPeriod } = renderYear();
    const december = within(month("December 2026"));
    const [dec] = december.getAllByRole("listitem");
    expect(dec).toHaveTextContent("Regular Dec 2026Live v1");
    expect(
      within(month("November 2026")).getByRole("listitem"),
    ).toHaveTextContent("Regular Nov 2026Draft · Replaces v1 · Out of date");
    expect(within(month("October 2026")).queryAllByRole("listitem")).toEqual(
      [],
    );
    fireEvent.click(within(dec!).getByRole("button"));
    expect(onPeriod).toHaveBeenCalledWith("regular/2026-12-01");

    fireEvent.click(screen.getByRole("button", { name: "2027" }));
    expect(
      within(month("February 2027")).getByRole("listitem"),
    ).toHaveTextContent("Regular Feb 2027No schedule");
  });

  it("lists the chosen day's Holidays, with whose, and its Milestones", () => {
    const { onPeriod } = renderYear();
    const chosen = () =>
      within(screen.getByRole("region", { name: "Chosen day" }));
    // Today, to begin with.
    expect(
      chosen().getByRole("heading", { name: "Friday 11 December 2026" }),
    ).toBeInTheDocument();
    expect(chosen().getByText("Nothing on this day.")).toBeInTheDocument();

    fireEvent.click(day("Mon 30 Nov 2026"));
    expect(day("Mon 30 Nov 2026")).toHaveAttribute("aria-pressed", "true");
    expect(
      chosen().getByRole("heading", { name: "Monday 30 November 2026" }),
    ).toBeInTheDocument();
    expect(chosen().getByText("St Andrew’s Day")).toBeInTheDocument();
    expect(
      chosen().getByText("Legal entity, Acme Construction (Scotland) Ltd"),
    ).toBeInTheDocument();
    const milestone = chosen().getByRole("button", {
      name: /Pay date · Regular Nov 2026/,
    });
    expect(milestone).toHaveTextContent("Draft · Replaces v1 · Out of date");
    fireEvent.click(milestone);
    expect(onPeriod).toHaveBeenCalledWith("regular/2026-11-01");

    fireEvent.click(day("Fri 25 Dec 2026"));
    expect(
      chosen().getByText(
        "Legal entity, Acme Construction (Scotland) Ltd; Account, Acme Construction; Payroll provider, Liffey Payroll Ltd",
      ),
    ).toBeInTheDocument();
  });
});

describe("the Year calendar, by Cycle", () => {
  /** Dec 2026, Live, and the Quarterly bonus's Oct – Dec 2026, both paid 31 Dec. */
  const byCycle: CalendarPeriod[] = [
    periods[1]!,
    {
      key: "bonus/2026-10-01",
      cycle: bonus,
      first: "2026-10-01",
      label: "Oct – Dec 2026",
      status: { kind: "draft" },
      dates: [
        { milestone: "Funding", on: "2026-12-22" },
        { milestone: "Pay date", on: "2026-12-31", payDate: true },
      ],
    },
  ];

  /** The swatches marking day `label`'s Cycles. */
  const swatchesOn = (label: string) =>
    [...day(label).querySelectorAll("[data-swatch]")].map(
      (swatch) => swatch.className.match(/bg-\w+-\d+/)?.[0],
    );

  it("marks each day with its Cycles' swatches, and names them in its tooltip", async () => {
    renderYear({ periods: byCycle });
    expect(swatchesOn("Thu 31 Dec 2026")).toEqual([
      "bg-indigo-600",
      "bg-orange-500",
    ]);
    expect(swatchesOn("Tue 22 Dec 2026")).toEqual(["bg-orange-500"]);
    const text = await tooltipOf(day("Thu 31 Dec 2026"));
    expect(text).toContain("Pay date · Regular Dec 2026");
    expect(text).toContain("Pay date · Quarterly bonus Oct – Dec 2026");
  });

  it("lists the periods starting in a month and the chosen day's Milestones by Cycle, opening each by its key", () => {
    const { onPeriod } = renderYear({ periods: byCycle });
    const october = within(month("October 2026")).getByRole("listitem");
    expect(october).toHaveTextContent("Quarterly bonus Oct – Dec 2026");
    expect(october.querySelector("[data-swatch]")).toHaveClass("bg-orange-500");

    fireEvent.click(day("Thu 31 Dec 2026"));
    const chosen = within(screen.getByRole("region", { name: "Chosen day" }));
    expect(
      chosen.getByRole("button", { name: /Pay date · Regular Dec 2026/ }),
    ).toBeInTheDocument();
    fireEvent.click(
      chosen.getByRole("button", {
        name: /Pay date · Quarterly bonus Oct – Dec 2026/,
      }),
    );
    expect(onPeriod).toHaveBeenCalledWith("bonus/2026-10-01");
  });

  it("marks a day with dates from more than one Cycle, saying so", async () => {
    renderYear({ periods: byCycle, clashes: new Set(["2026-12-31"]) });
    expect(day("Thu 31 Dec 2026")).toHaveAttribute("data-clash");
    expect(day("Tue 22 Dec 2026")).not.toHaveAttribute("data-clash");
    expect(await tooltipOf(day("Thu 31 Dec 2026"))).toContain(
      "Dates from more than one cycle on this day",
    );
  });
});
