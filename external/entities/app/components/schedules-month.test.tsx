import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type { Party } from "../lib/milestone-sets";
import type { Calendar } from "../lib/schedules/schedule";

import {
  monthOf,
  type CalendarParty,
  type CalendarPeriod,
} from "../lib/schedules/calendar";
import { SchedulesMonth } from "./schedules-month";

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
];

function renderMonth(
  props: Partial<Parameters<typeof SchedulesMonth>[0]> = {},
) {
  const onPeriod = vi.fn();
  function Page() {
    const [month, setMonth] = useState(monthOf("2026-12-11"));
    const [hidden, setHidden] = useState<ReadonlySet<Party>>(new Set());
    return (
      <SchedulesMonth
        parties={parties}
        calendar={calendar}
        periods={periods}
        span={{ from: "2026-11-01", to: "2027-12-01" }}
        today="2026-12-11"
        month={month}
        onMonth={setMonth}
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

const day = (label: string) => screen.getByRole("group", { name: label });

const chipsOn = (label: string) =>
  within(day(label))
    .queryAllByRole("button")
    .filter((button) => button.hasAttribute("data-tone"));

async function tooltipOf(trigger: Element) {
  fireEvent.focus(trigger);
  const tooltip = await screen.findByRole("tooltip");
  const shown = {
    text: tooltip.textContent,
    tone: document
      .querySelector("[data-slot=tooltip-content]")
      ?.getAttribute("data-tone"),
  };
  await act(async () => {
    fireEvent.blur(trigger);
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
  return shown;
}

describe("the Month calendar", () => {
  it("opens on today's month, Monday first, moving a month at a time", () => {
    renderMonth();
    expect(
      screen.getByRole("heading", { name: "December 2026" }),
    ).toBeInTheDocument();
    const days = screen.getAllByRole("group", {
      name: /^\w+day \d+ \w+ \d{4}$/,
    });
    expect(days[0]).toHaveAccessibleName("Monday 30 November 2026");
    expect(days.at(-1)).toHaveAccessibleName("Sunday 3 January 2027");

    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(
      screen.getByRole("heading", { name: "January 2027" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(
      screen.getByRole("heading", { name: "December 2026" }),
    ).toBeInTheDocument();
  });

  it("moves no further than its span", () => {
    renderMonth({ span: { from: "2026-12-01", to: "2027-01-01" } });
    expect(
      screen.getByRole("button", { name: "Previous month" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("button", { name: "Next month" })).toBeDisabled();
  });

  it("lists each day's Milestones as chips, the Pay date bold", () => {
    renderMonth();
    const [funding] = chipsOn("Tuesday 29 December 2026");
    expect(funding).toHaveTextContent("Funding Dec ’26");
    const [payDate] = chipsOn("Thursday 31 December 2026");
    expect(payDate).toHaveTextContent("Pay date Dec ’26");
    expect(payDate).toHaveAttribute("data-pay-date");
    expect(funding).not.toHaveAttribute("data-pay-date");
  });

  it("draws Live chips solid, Drafts dashed and Out of date ones red", () => {
    renderMonth({
      periods: [
        ...periods,
        {
          first: "2026-11-01",
          key: "regular/2026-11-01",
          cycle: regular,
          label: "Nov 2026",
          status: { kind: "draft", replaces: 1, outOfDate: true },
          dates: [{ milestone: "Pay date", on: "2026-12-01", payDate: true }],
        },
      ],
    });
    expect(chipsOn("Thursday 31 December 2026")[0]).toHaveAttribute(
      "data-tone",
      "success",
    );
    expect(chipsOn("Tuesday 1 December 2026")[0]).toHaveAttribute(
      "data-tone",
      "critical",
    );
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(chipsOn("Friday 29 January 2027")[0]).toHaveAttribute(
      "data-tone",
      "progress",
    );
  });

  it("fades the Drafts not chosen", () => {
    renderMonth({
      periods: [periods[0]!, { ...periods[1]!, unchosen: true }],
    });
    expect(chipsOn("Thursday 31 December 2026")[0]).not.toHaveAttribute(
      "data-faded",
    );
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(chipsOn("Friday 29 January 2027")[0]).toHaveAttribute("data-faded");
  });

  it("leaves a struck-through ghost on the Live date a replacing Draft moves", async () => {
    renderMonth({
      periods: [
        {
          first: "2026-12-01",
          key: "regular/2026-12-01",
          cycle: regular,
          label: "Dec 2026",
          status: { kind: "draft", replaces: 1 },
          dates: [
            { milestone: "Funding", on: "2026-12-24", live: "2026-12-29" },
            { milestone: "Pay date", on: "2026-12-31", payDate: true },
          ],
        },
      ],
    });
    const [draft] = chipsOn("Thursday 24 December 2026");
    expect(draft).toHaveAttribute("data-tone", "progress");
    expect(draft).not.toHaveAttribute("data-ghost");
    const [ghost] = chipsOn("Tuesday 29 December 2026");
    expect(ghost).toHaveTextContent("Funding Dec ’26");
    expect(ghost).toHaveAttribute("data-ghost");
    expect(ghost!.querySelector("s")).not.toBeNull();
    expect((await tooltipOf(ghost!)).text).toContain(
      "Live, moving to Thu 24 Dec if approved",
    );
    expect((await tooltipOf(draft!)).text).toContain("Live: Tue 29 Dec");
    expect(chipsOn("Thursday 31 December 2026")).toHaveLength(1);
  });

  it("marks a moved Milestone with an arrow and says why", async () => {
    renderMonth({
      periods: [
        {
          ...periods[0]!,
          dates: [
            {
              milestone: "Funding",
              on: "2026-12-24",
              moved: "Moved from Fri 25 Dec (Christmas Day: Legal Entity, GB)",
            },
          ],
        },
      ],
    });
    const [chip] = chipsOn("Thursday 24 December 2026");
    expect(chip!.querySelector("svg[data-moved]")).not.toBeNull();
    expect((await tooltipOf(chip!)).text).toContain(
      "Moved from Fri 25 Dec (Christmas Day: Legal Entity, GB)",
    );
  });

  it("opens the period of a chip chosen", () => {
    const { onPeriod } = renderMonth();
    fireEvent.click(chipsOn("Thursday 31 December 2026")[0]!);
    expect(onPeriod).toHaveBeenCalledWith("regular/2026-12-01");
  });

  it("flags each period's first day with its status, its Cycle shown by its swatch", async () => {
    const { onPeriod } = renderMonth();
    const flag = within(day("Tuesday 1 December 2026")).getByRole("button", {
      name: "Starts Dec ’26, Regular, Live v1",
    });
    // The bar shows the Cycle and the dot its status; their names are read out.
    expect(flag.querySelectorAll("[data-swatch]")).toHaveLength(1);
    expect(flag.querySelector("[data-slot=status-dot]")).toHaveAttribute(
      "data-tone",
      "success",
    );
    expect(flag).toHaveTextContent(/^Starts Dec ’26$/);
    expect(await tooltipOf(flag)).toEqual({
      text: expect.stringContaining("Live v1"),
      tone: "success",
    });
    expect(
      within(day("Wednesday 2 December 2026")).queryByRole("button", {
        name: /^Starts/,
      }),
    ).toBeNull();
    fireEvent.click(flag);
    expect(onPeriod).toHaveBeenCalledWith("regular/2026-12-01");
  });

  it("flags a period with no Schedule with no status dot, saying so", () => {
    renderMonth({
      periods: [{ ...periods[0]!, status: { kind: "none" }, dates: [] }],
    });
    const flag = within(day("Tuesday 1 December 2026")).getByRole("button", {
      name: "Starts Dec ’26, Regular, No Schedule",
    });
    expect(flag.querySelector("[data-slot=status-dot]")).toBeNull();
  });

  it("hatches a Closure, and draws a line along the top of a Holiday or Closure for each Party keeping it", () => {
    renderMonth({
      parties: [
        {
          ...parties[0]!,
          closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
        },
        ...parties.slice(1),
      ],
    });
    const keeping = (label: string) =>
      [...day(label).querySelectorAll("[data-keeping]")].map((line) =>
        line.getAttribute("data-keeping"),
      );
    expect(day("Thursday 24 December 2026")).toHaveAttribute("data-closure");
    expect(keeping("Thursday 24 December 2026")).toEqual(["legalEntity"]);
    expect(day("Friday 25 December 2026")).not.toHaveAttribute("data-closure");
    expect(keeping("Friday 25 December 2026")).toEqual([
      "legalEntity",
      "account",
      "payrollProvider",
    ]);
    expect(keeping("Tuesday 29 December 2026")).toEqual([]);
  });

  it("shows a Holiday once, with whose it is", () => {
    renderMonth();
    const christmas = within(day("Friday 25 December 2026")).getAllByText(
      "Christmas Day",
    );
    expect(christmas).toHaveLength(1);
    expect(christmas[0]!.closest("[data-holiday]")).toHaveAccessibleDescription(
      "Legal Entity, Account and Payroll provider",
    );
  });

  it("hides a Party's Holidays when it's toggled off", () => {
    renderMonth();
    const toggles = screen.getByRole("group", { name: "Holidays of" });
    const provider = within(toggles).getByRole("button", {
      name: /Payroll provider/,
    });
    expect(provider).toHaveAttribute("aria-pressed", "true");
    expect(provider).toHaveTextContent("Liffey Payroll Ltd");
    expect(provider).toHaveTextContent("Ireland");
    expect(
      within(toggles).getByRole("button", { name: /Legal Entity/ }),
    ).toHaveTextContent("Scotland, United Kingdom");

    fireEvent.click(within(toggles).getByRole("button", { name: /Legal/ }));
    fireEvent.click(within(toggles).getByRole("button", { name: /Account/ }));
    expect(
      within(toggles).getByRole("button", { name: /Legal Entity/ }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      within(day("Monday 28 December 2026")).queryByText("Boxing Day"),
    ).toBeNull();
    expect(
      within(day("Friday 25 December 2026"))
        .getByText("Christmas Day")
        .closest("[data-holiday]"),
    ).toHaveAccessibleDescription("Payroll provider");
    expect(
      within(day("Monday 30 November 2026")).queryByText("St Andrew’s Day"),
    ).toBeNull();
  });

  it("greys a day only when it's non-working for every Party shown", () => {
    renderMonth();
    expect(day("Saturday 26 December 2026")).toHaveAttribute(
      "data-non-working",
    );
    expect(day("Friday 25 December 2026")).toHaveAttribute("data-non-working");
    expect(day("Monday 28 December 2026")).not.toHaveAttribute(
      "data-non-working",
    );
    expect(day("Tuesday 29 December 2026")).not.toHaveAttribute(
      "data-non-working",
    );

    const toggles = screen.getByRole("group", { name: "Holidays of" });
    fireEvent.click(
      within(toggles).getByRole("button", { name: /Payroll provider/ }),
    );
    expect(day("Monday 28 December 2026")).toHaveAttribute("data-non-working");
  });
});

describe("the Month calendar, by Cycle", () => {
  const byCycle: CalendarPeriod[] = [
    periods[0]!,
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

  it("labels each Schedule's chips by its Cycle: its swatch, and its name in the tooltip", async () => {
    renderMonth({ periods: byCycle });
    const [regularPayDate, bonusPayDate] = chipsOn("Thursday 31 December 2026");
    expect(regularPayDate!.querySelector("[data-swatch]")).toHaveClass(
      "bg-category-1",
    );
    expect(bonusPayDate!.querySelector("[data-swatch]")).toHaveClass(
      "bg-category-2",
    );
    expect(bonusPayDate).toHaveTextContent("Pay date Oct – Dec ’26");
    expect((await tooltipOf(bonusPayDate!)).text).toContain(
      "Pay date · Quarterly bonus Oct – Dec 2026",
    );
    expect((await tooltipOf(regularPayDate!)).text).toContain(
      "Pay date · Regular Dec 2026",
    );
  });

  it("flags a period's first day with its Cycle, and opens a chosen chip's period by its key", () => {
    const { onPeriod } = renderMonth({
      periods: byCycle,
      span: { from: "2026-10-01", to: "2027-12-01" },
    });
    fireEvent.click(chipsOn("Thursday 31 December 2026")[1]!);
    expect(onPeriod).toHaveBeenCalledWith("bonus/2026-10-01");

    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    const flag = within(day("Thursday 1 October 2026")).getByRole("button", {
      name: "Starts Oct – Dec ’26, Quarterly bonus, Draft · New",
    });
    expect(flag.querySelector("[data-swatch]")).toHaveClass("bg-category-2");
  });

  it("marks the chips on a day with dates from more than one Cycle, saying so", async () => {
    renderMonth({ periods: byCycle, clashes: new Set(["2026-12-31"]) });
    const onClash = chipsOn("Thursday 31 December 2026");
    expect(onClash).toHaveLength(2);
    for (const chip of onClash) expect(chip).toHaveAttribute("data-clash");
    expect(chipsOn("Tuesday 22 December 2026")[0]).not.toHaveAttribute(
      "data-clash",
    );
    expect((await tooltipOf(onClash[0]!)).text).toContain(
      "Dates from more than one Cycle on this day",
    );
  });
});
