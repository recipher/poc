// @vitest-environment node
import { describe, expect, it } from "vitest";

import { addDays } from "./days.ts";
import {
  leaveYearHolding,
  leaveYearsEnded,
  leaveYearsOf,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "./leave-year.ts";
import type { LeaveYear } from "./leave-year-setting.ts";
import { redrawnYearsOf, sameLeaveYear } from "./redrawn-years.ts";

// A Worker's Leave years redrawn when their Start date is corrected (ADR
// 0104, ADR 0106), in dates alone: which each closed one becomes, what
// fills the space between two, and where an Adjustment goes.

const byStart = (months = 0): LeaveYear => ({ from: "startDate", months });
const january: LeaveYear = { day: 1, month: 1 };

/** `years` once every one that has ended by `today` is closed. */
const closedBy = (
  years: WorkerLeaveYears,
  today: string,
): WorkerLeaveYears => ({
  ...years,
  closed: [...years.closed, ...leaveYearsEnded(years, today)],
});

/** The years of a Worker from `startDate` by `leaveYear`, none closed. */
const yearsOf = (leaveYear: LeaveYear, startDate: string) =>
  leaveYearsOf({ leaveYear, startDate, carryOvers: [] });

const text = ({ bounds: { start, end } }: WorkerLeaveYear) => `${start} ${end}`;
const becoming = ({ closed }: ReturnType<typeof redrawnYearsOf>) =>
  closed.map(({ is }) => (is ? text(is) : "gone"));

describe("A closed Leave year redrawn", () => {
  const years = closedBy(yearsOf(byStart(), "2025-03-15"), "2026-06-01");

  it("becomes the one from the corrected Start date sharing most of its days", () => {
    expect(years.closed.map(text)).toEqual(["2025-03-15 2026-03-14"]);
    expect(becoming(redrawnYearsOf(years, "2025-03-01", "2026-06-01"))).toEqual(
      ["2025-03-01 2026-02-28"],
    );
    expect(becoming(redrawnYearsOf(years, "2025-03-20", "2026-06-01"))).toEqual(
      ["2025-03-20 2026-03-19"],
    );
    // Four months back in its calendar year, but one to the next.
    expect(becoming(redrawnYearsOf(years, "2025-12-20", "2026-06-01"))).toEqual(
      ["2024-12-20 2025-12-19"],
    );
  });

  it("keeps its dates for a correction of exactly a year", () => {
    for (const startDate of ["2024-03-15", "2026-03-15"]) {
      const { closed, filled } = redrawnYearsOf(years, startDate, "2026-06-01");
      expect(closed.every(({ was, is }) => is && sameLeaveYear(was, is))).toBe(
        true,
      );
      expect(filled).toEqual([]);
    }
  });

  it("becomes the earlier of two that share as many of its days", () => {
    // 2024's 366 days, 183 on each side of 2 July.
    const one = closedBy(yearsOf(byStart(), "2024-01-01"), "2025-01-05");
    expect(becoming(redrawnYearsOf(one, "2024-07-02", "2027-01-05"))).toEqual([
      "2023-07-02 2024-07-01",
    ]);
  });

  it("goes the same way as the others, so none is left between them", () => {
    // Alone, 2024 would go back to July 2023 and 2025 on to July 2025.
    const two = closedBy(
      closedBy(yearsOf(byStart(), "2024-01-01"), "2025-01-05"),
      "2026-01-05",
    );
    expect(becoming(redrawnYearsOf(two, "2024-07-02", "2027-01-05"))).toEqual([
      "2024-07-02 2025-07-01",
      "2025-07-02 2026-07-01",
    ]);
  });

  it("is open again where it hasn't ended, and those after it", () => {
    const on = "2026-03-20";
    const two = closedBy(yearsOf(byStart(), "2025-03-15"), on);
    const { closed, leaveYears } = redrawnYearsOf(two, "2025-04-01", on);
    expect(closed.map(({ is }) => is)).toEqual([undefined]);
    expect(leaveYears.closed).toEqual([]);
    expect(leaveYearHolding(leaveYears, on).bounds).toEqual({
      start: "2025-04-01",
      end: "2026-03-31",
    });
  });
});

describe("Where a fixed day and month meets the Start date", () => {
  /** 2026 closed from 1 January, then by the Start date, 1 March. */
  const fixedFirst = closedBy(
    {
      ...closedBy(yearsOf(january, "2025-03-01"), "2027-01-05"),
      leaveYear: byStart(),
    },
    "2028-04-01",
  );

  it("cuts down the first year after the switch, either way", () => {
    expect(fixedFirst.closed).toEqual([
      { year: 2026, bounds: { start: "2026-01-01", end: "2026-12-31" } },
      {
        year: 2026,
        bounds: { start: "2027-01-01", end: "2027-02-28" },
        cutFrom: { start: "2026-03-01", end: "2027-02-28" },
        monthsAfterStart: 0,
      },
      {
        year: 2027,
        bounds: { start: "2027-03-01", end: "2028-02-29" },
        monthsAfterStart: 0,
      },
    ]);
    const back = closedBy(
      {
        ...closedBy(yearsOf(byStart(), "2025-03-01"), "2027-03-05"),
        leaveYear: january,
      },
      "2028-01-05",
    );
    expect(back.closed).toEqual([
      {
        year: 2026,
        bounds: { start: "2026-03-01", end: "2027-02-28" },
        monthsAfterStart: 0,
      },
      {
        year: 2027,
        bounds: { start: "2027-03-01", end: "2027-12-31" },
        cutFrom: { start: "2027-01-01", end: "2027-12-31" },
      },
    ]);
  });

  it("stretches or shrinks the one cut down, the fixed one keeping its dates", () => {
    const today = "2028-06-01";
    expect(becoming(redrawnYearsOf(fixedFirst, "2025-03-15", today))).toEqual([
      "2026-01-01 2026-12-31",
      "2027-01-01 2027-03-14",
      "2027-03-15 2028-03-14",
    ]);
    expect(becoming(redrawnYearsOf(fixedFirst, "2025-01-10", today))).toEqual([
      "2026-01-01 2026-12-31",
      "2027-01-01 2027-01-09",
      "2027-01-10 2028-01-09",
    ]);
  });

  it("has it go where no days are left, and come back with them", () => {
    const today = "2028-06-01";
    const went = redrawnYearsOf(fixedFirst, "2024-12-20", today);
    expect(becoming(went)).toEqual([
      "2026-01-01 2026-12-31",
      "gone",
      "2027-01-01 2027-12-19",
    ]);
    const cameBack = redrawnYearsOf(went.leaveYears, "2025-03-01", today);
    expect(cameBack.filled).toHaveLength(1);
    expect(cameBack.leaveYears.closed).toEqual(fixedFirst.closed);
  });

  it("closes the days left before a fixed one", () => {
    const today = "2027-02-01";
    const years = closedBy(
      {
        ...closedBy(yearsOf(byStart(), "2024-12-20"), "2025-12-25"),
        leaveYear: january,
      },
      today,
    );
    expect(years.closed.map(text)).toEqual([
      "2024-12-20 2025-12-19",
      "2025-12-20 2025-12-31",
      "2026-01-01 2026-12-31",
    ]);
    const later = redrawnYearsOf(years, "2025-01-10", today).leaveYears;
    expect(later.closed.map(text)).toEqual([
      "2025-01-10 2026-01-09",
      "2026-01-10 2026-12-31",
    ]);
    expect(
      redrawnYearsOf(later, "2024-12-20", today).leaveYears.closed,
    ).toEqual(years.closed);
  });
});

describe("An Adjustment's day", () => {
  const years = closedBy(yearsOf(byStart(), "2025-03-15"), "2026-06-01");
  const day = (startDate: string, on: string, today = "2026-06-01") =>
    redrawnYearsOf(years, startDate, today).adjustmentDay(on);

  it("moves with the Leave year it's the first of, closed or open", () => {
    expect(day("2025-03-01", "2025-03-15")).toBe("2025-03-01");
    expect(day("2025-03-01", "2026-03-15")).toBe("2026-03-01");
    expect(day("2025-03-01", "2027-03-15")).toBe("2027-03-01");
    expect(day("2025-07-01", "2025-03-15")).toBe("2025-07-01");
  });

  it("stays where it's of its own", () => {
    expect(day("2025-03-01", "2026-03-05")).toBe("2026-03-05");
  });

  it("moves with the first day of a cut-down one still open", () => {
    const moved = {
      ...closedBy(yearsOf(byStart(), "2025-03-15"), "2026-03-20"),
      leaveYear: january,
    };
    expect(
      redrawnYearsOf(moved, "2025-03-01", "2026-06-01").adjustmentDay(
        "2026-03-15",
      ),
    ).toBe("2026-03-01");
  });
});

/** Numbers from 0 to below 1, the same each run for a `seed`. */
function numbersFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe("After any run of corrections, switches and job runs", () => {
  it("every day from the first closed Leave year falls in exactly one", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const random = numbersFrom(seed);
      const upTo = (most: number) => Math.floor(random() * most);
      const setting = (): LeaveYear =>
        random() < 0.4
          ? { day: 1 + upTo(28), month: 1 + upTo(12) }
          : byStart(upTo(12));
      let today = "2027-01-01";
      let years = yearsOf(setting(), addDays("2024-01-01", upTo(900)));
      const steps: string[] = [];
      for (let step = 0; step < 12; step++) {
        const what = random();
        if (what < 0.4) {
          today = addDays(today, upTo(420));
          const before = years.closed.length;
          years = closedBy(years, today);
          steps.push(`${today}: closed ${years.closed.length - before}`);
        } else if (what < 0.6) {
          years = { ...years, leaveYear: setting() };
          steps.push(`${today}: ${JSON.stringify(years.leaveYear)}`);
        } else {
          const days = [upTo(20), 365, upTo(365), upTo(800)][upTo(4)]!;
          const startDate = addDays(
            years.startDate,
            random() < 0.5 ? days : -days,
          );
          const its = redrawnYearsOf(years, startDate, today);
          steps.push(`${today}: from ${years.startDate} to ${startDate}`);
          const kept = (fixed: readonly WorkerLeaveYear[]) =>
            fixed.filter(
              ({ monthsAfterStart }) => monthsAfterStart === undefined,
            );
          const why = `${seed}: ${steps.join("; ")}`;
          // Those on a fixed day keep their last day, wherever they stay.
          for (const { was, is } of its.closed) {
            if (is) expect(is.bounds.end >= today, why).toBe(false);
            if (is && kept([was]).length > 0) {
              expect(is.bounds.end, why).toBe(was.bounds.end);
            }
          }
          years = its.leaveYears;
        }
        const why = `${seed}: ${steps.join("; ")}`;
        const { closed } = years;
        for (const [index, { bounds }] of closed.entries()) {
          expect(bounds.start <= bounds.end, why).toBe(true);
          if (index > 0) {
            expect(bounds.start, why).toBe(
              addDays(closed[index - 1]!.bounds.end, 1),
            );
          }
        }
        if (closed.length === 0) continue;
        // Each day in the one holding it, which begins after the one before.
        let next = closed[0]!.bounds.start;
        while (next <= addDays(today, 800)) {
          const { bounds, cutFrom } = leaveYearHolding(years, next);
          expect(bounds.start, why).toBe(next);
          expect((cutFrom ?? bounds).end >= bounds.end, why).toBe(true);
          for (const day of [bounds.end, addDays(bounds.start, 1)]) {
            if (day > bounds.end) continue;
            expect(leaveYearHolding(years, day).bounds, why).toEqual(bounds);
          }
          next = addDays(bounds.end, 1);
        }
      }
    }
  });
});
