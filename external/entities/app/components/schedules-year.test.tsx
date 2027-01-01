import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type { Party } from "../lib/milestone-sets";
import type { Calendar } from "../lib/schedules/schedule";

import {
  chipLooks,
  type CalendarParty,
  type CalendarPeriod,
} from "../lib/schedules/calendar";
import { chooseYear } from "../test/choose-year";
import { SchedulesYear } from "./schedules-year";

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

const regular = { name: "Regular", swatch: "bg-category-1" };
const bonus = { name: "Quarterly bonus", swatch: "bg-category-2" };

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
  function Page() {
    const [year, setYear] = useState(2026);
    const [hidden, setHidden] = useState<ReadonlySet<Party>>(new Set());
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
        hidden={hidden}
        onHidden={setHidden}
        {...props}
      />
    );
  }
  render(<Page />);
  return { onPeriod };
}

const day = (label: string) => screen.getByRole("button", { name: label });

const month = (label: string) => screen.getByRole("group", { name: label });

const linesOn = (label: string) =>
  [...day(label).querySelectorAll("[data-keeping]")].map((line) =>
    line.getAttribute("data-keeping"),
  );

async function tooltipOf(trigger: Element) {
  return (await openTooltip(trigger)).text;
}

async function tooltipToneOf(trigger: Element) {
  return (await openTooltip(trigger)).tone;
}

async function openTooltip(trigger: Element) {
  fireEvent.focus(trigger);
  const tooltip = await screen.findByRole("tooltip");
  const text = tooltip.textContent;
  const tone = document
    .querySelector("[data-slot=tooltip-content]")!
    .getAttribute("data-tone");
  await act(async () => {
    fireEvent.blur(trigger);
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
  return { text, tone };
}

describe("the Year calendar", () => {
  it("shows today's year as twelve months, with a choice of the years of its span", async () => {
    renderYear();
    const select = screen.getByRole("combobox", { name: "Year" });
    expect(select).toHaveTextContent("2026");
    expect(month("January 2026")).toBeInTheDocument();
    expect(month("December 2026")).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: /^\w+ 2026$/ })).toHaveLength(
      12,
    );
    expect(within(month("February 2026")).getAllByRole("button")).toHaveLength(
      28,
    );

    fireEvent.keyDown(select, { key: "Enter" });
    expect(
      (await screen.findAllByRole("option")).map((each) => each.textContent),
    ).toEqual(["2026", "2027"]);
    fireEvent.click(screen.getByRole("option", { name: "2027" }));
    expect(month("January 2027")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "January 2026" })).toBeNull();
  });

  it("marks a Pay date, bold, and other Milestones, in the Month calendar's chip colours by status", async () => {
    renderYear();
    expect(day("Thursday 31 December 2026")).toHaveAttribute(
      "data-mark",
      "pay-date",
    );
    expect(day("Thursday 31 December 2026")).toHaveAttribute(
      "data-tone",
      "success",
    );
    expect(day("Thursday 31 December 2026")).toHaveClass(
      "font-semibold",
      ...chipLooks.success!.split(" "),
    );
    expect(day("Tuesday 29 December 2026")).toHaveAttribute(
      "data-mark",
      "milestone",
    );
    expect(day("Tuesday 29 December 2026")).toHaveAttribute(
      "data-tone",
      "success",
    );
    expect(day("Tuesday 29 December 2026")).toHaveClass(
      ...chipLooks.success!.split(" "),
    );
    expect(day("Tuesday 29 December 2026")).not.toHaveClass("font-semibold");
    expect(day("Thursday 26 November 2026")).toHaveAttribute(
      "data-mark",
      "milestone",
    );
    expect(day("Thursday 26 November 2026")).toHaveAttribute(
      "data-tone",
      "critical",
    );
    expect(day("Thursday 26 November 2026")).toHaveClass(
      ...chipLooks.critical!.split(" "),
    );
    expect(day("Wednesday 30 December 2026")).not.toHaveAttribute("data-mark");

    await chooseYear("2027");
    expect(day("Friday 29 January 2027")).toHaveAttribute(
      "data-mark",
      "pay-date",
    );
    expect(day("Friday 29 January 2027")).toHaveAttribute(
      "data-tone",
      "progress",
    );
    expect(day("Friday 29 January 2027")).toHaveClass(
      ...chipLooks.progress!.split(" "),
    );
  });

  it("fades the Drafts not chosen", async () => {
    renderYear({
      periods: [periods[1]!, { ...periods[2]!, unchosen: true }],
    });
    expect(day("Thursday 31 December 2026")).not.toHaveAttribute("data-faded");
    await chooseYear("2027");
    expect(day("Friday 29 January 2027")).toHaveAttribute("data-faded");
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
    expect(day("Thursday 24 December 2026")).toHaveAttribute(
      "data-mark",
      "milestone",
    );
    expect(day("Tuesday 29 December 2026")).toHaveAttribute(
      "data-mark",
      "ghost",
    );
  });

  it("linesOn a Holiday in the colours of the Parties keeping it", () => {
    renderYear();
    expect(linesOn("Friday 25 December 2026")).toEqual([
      "legalEntity",
      "account",
      "payrollProvider",
    ]);
    expect(linesOn("Monday 28 December 2026")).toEqual([
      "legalEntity",
      "account",
    ]);
    expect(linesOn("Monday 30 November 2026")).toEqual(["legalEntity"]);
    expect(linesOn("Tuesday 29 December 2026")).toEqual([]);
  });

  it("hatches a Closure, and marks a moved date with an arrow", () => {
    renderYear({
      parties: [
        {
          ...parties[0]!,
          closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
        },
      ],
      periods: [
        {
          ...periods[1]!,
          dates: [
            {
              milestone: "Funding",
              on: "2026-12-23",
              moved: "Moved from Thu 24 Dec",
            },
          ],
        },
      ],
    });
    expect(day("Thursday 24 December 2026")).toHaveAttribute("data-closure");
    expect(linesOn("Thursday 24 December 2026")).toEqual(["legalEntity"]);
    expect(day("Wednesday 23 December 2026")).not.toHaveAttribute(
      "data-closure",
    );
    expect(
      day("Wednesday 23 December 2026").querySelector("svg[data-moved]"),
    ).not.toBeNull();
  });

  it("leaves a Party's Holidays out when it's toggled off", () => {
    renderYear();
    const toggles = screen.getByRole("group", { name: "Holidays of" });
    fireEvent.click(within(toggles).getByRole("button", { name: /Legal/ }));
    expect(
      within(toggles).getByRole("button", { name: /Legal Entity/ }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(linesOn("Friday 25 December 2026")).toEqual([
      "account",
      "payrollProvider",
    ]);
    expect(linesOn("Monday 30 November 2026")).toEqual([]);
  });

  it("says in a tooltip everything on a day", async () => {
    renderYear();
    const text = await tooltipOf(day("Monday 30 November 2026"));
    expect(text).toContain("St Andrew’s Day: Legal Entity");
    expect(text).toContain(
      "Pay date · Regular Nov 2026: Draft · Replaces v1 · Out of date",
    );
  });

  it("colours a day's tooltip by its Schedule's status, as the Month calendar's are", async () => {
    renderYear();
    expect(await tooltipToneOf(day("Monday 30 November 2026"))).toBe(
      "critical",
    );
    expect(await tooltipToneOf(day("Thursday 31 December 2026"))).toBe(
      "success",
    );
    await chooseYear("2027");
    expect(await tooltipToneOf(day("Friday 29 January 2027"))).toBe("progress");
  });

  it("lists under each month the Pay periods starting in it, with their status", async () => {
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

    await chooseYear("2027");
    expect(
      within(month("February 2027")).getByRole("listitem"),
    ).toHaveTextContent("Regular Feb 2027No Schedule");
  });

  it("lists the chosen day's Holidays, with whose, and its Milestones", () => {
    const { onPeriod } = renderYear();
    const chosen = () =>
      within(screen.getByRole("region", { name: "Chosen day" }));
    expect(
      chosen().getByRole("heading", { name: "Friday 11 December 2026" }),
    ).toBeInTheDocument();
    expect(chosen().getByText("Nothing on this day.")).toBeInTheDocument();

    fireEvent.click(day("Monday 30 November 2026"));
    expect(day("Monday 30 November 2026")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      chosen().getByRole("heading", { name: "Monday 30 November 2026" }),
    ).toBeInTheDocument();
    expect(chosen().getByText("St Andrew’s Day")).toBeInTheDocument();
    expect(
      chosen().getByText("Legal Entity, Acme Construction (Scotland) Ltd"),
    ).toBeInTheDocument();
    const milestone = chosen().getByRole("button", {
      name: /Pay date · Regular Nov 2026/,
    });
    expect(milestone).toHaveTextContent("Draft · Replaces v1 · Out of date");
    fireEvent.click(milestone);
    expect(onPeriod).toHaveBeenCalledWith("regular/2026-11-01");

    fireEvent.click(day("Friday 25 December 2026"));
    expect(
      chosen().getByText(
        "Legal Entity, Acme Construction (Scotland) Ltd; Account, Acme Construction; Payroll provider, Liffey Payroll Ltd",
      ),
    ).toBeInTheDocument();
  });
});

describe("the Year calendar, by Cycle", () => {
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

  const swatchesOn = (label: string) =>
    [...day(label).querySelectorAll("[data-swatch]")].map(
      (swatch) => swatch.className.match(/bg-category-\d/)?.[0],
    );

  it("marks each day with its Cycles' swatches, and names them in its tooltip", async () => {
    renderYear({ periods: byCycle });
    expect(swatchesOn("Thursday 31 December 2026")).toEqual([
      "bg-category-1",
      "bg-category-2",
    ]);
    expect(swatchesOn("Tuesday 22 December 2026")).toEqual(["bg-category-2"]);
    const text = await tooltipOf(day("Thursday 31 December 2026"));
    expect(text).toContain("Pay date · Regular Dec 2026");
    expect(text).toContain("Pay date · Quarterly bonus Oct – Dec 2026");
  });

  it("lists the periods starting in a month and the chosen day's Milestones by Cycle, opening each by its key", () => {
    const { onPeriod } = renderYear({ periods: byCycle });
    const october = within(month("October 2026")).getByRole("listitem");
    expect(october).toHaveTextContent("Quarterly bonus Oct – Dec 2026");
    expect(october.querySelector("[data-swatch]")).toHaveClass("bg-category-2");

    fireEvent.click(day("Thursday 31 December 2026"));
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
    expect(day("Thursday 31 December 2026")).toHaveAttribute("data-clash");
    expect(day("Tuesday 22 December 2026")).not.toHaveAttribute("data-clash");
    expect(await tooltipOf(day("Thursday 31 December 2026"))).toContain(
      "Dates from more than one Cycle on this day",
    );
  });
});
