import { describe, expect, it } from "vitest";

import { stepDifferences, stepsGiveLess } from "./step-differences.ts";
import type { Step } from "./steps.ts";

// A Policy's Steps (ADR 0105) against the layer above's, for the marks and
// notes on its page. Japan's here are 10 days, 11 at 1 year 6 months, 12 at
// 2 years 6 months and 14 at 3 years 6 months.

const japan = {
  unit: "days",
  allowance: 10,
  list: [
    { months: 18, allowance: 11 },
    { months: 30, allowance: 12 },
    { months: 42, allowance: 14 },
  ],
} as const;
const own = (list: readonly Step[], allowance = 10) => ({
  unit: "days" as const,
  allowance,
  list,
});

describe("how Steps differ from the layer above's", () => {
  it("is what that gives, one added, or one left out", () => {
    const [same, more, added] = [
      { months: 18, allowance: 11 },
      { months: 30, allowance: 13 },
      { months: 36, allowance: 14 },
    ];
    expect(stepDifferences(own([same!, more!, added!]), japan)).toEqual({
      steps: [
        { step: same, added: false },
        { step: more, added: false, was: "12 days" },
        { step: added, added: true },
      ],
      leftOut: [{ months: 42, allowance: 14 }],
    });
  });

  it("is every amount in another unit, as none is the same", () => {
    expect(
      stepDifferences(
        { unit: "hours", list: [{ months: 18, allowance: 11 }] },
        japan,
      ).steps,
    ).toEqual([
      { step: { months: 18, allowance: 11 }, added: false, was: "11 days" },
    ]);
  });
});

describe("where Steps give less than the layer above's", () => {
  it("is nowhere where they give as much or more all along", () => {
    expect(stepsGiveLess(own(japan.list), japan)).toEqual([]);
    expect(stepsGiveLess(own([{ months: 18, allowance: 14 }]), japan)).toEqual(
      [],
    );
  });

  it("is the first Length of service that has less, both amounts said", () => {
    expect(stepsGiveLess(own([{ months: 18, allowance: 11 }]), japan)).toEqual([
      "at 2 years 6 months’ service, 11 days here and 12 days there",
    ]);
    // Less from one of its own too, the layer above's having come sooner.
    expect(
      stepsGiveLess(own([{ months: 12, allowance: 10.5 }], 10), {
        ...japan,
        list: [{ months: 6, allowance: 12 }],
      }),
    ).toEqual(["at 6 months’ service, 10 days here and 12 days there"]);
    expect(stepsGiveLess(own([], 10), japan)).toEqual([
      "at 1 year 6 months’ service, 10 days here and 11 days there",
    ]);
  });

  it("counts the Allowance before any Step", () => {
    expect(stepsGiveLess(own(japan.list, 9), japan)).toEqual([
      "before any Step, 9 days here and 10 days there",
    ]);
  });

  it("waits for one still being typed, and compares nothing in another unit", () => {
    expect(
      stepsGiveLess(
        own([
          { months: 18, allowance: Number.NaN },
          { months: Number.NaN, allowance: 12 },
          ...japan.list.slice(1),
        ]),
        japan,
      ),
    ).toEqual([]);
    expect(
      stepsGiveLess({ ...own([]), unit: "hours", allowance: 1 }, japan),
    ).toEqual([]);
  });

  it("compares nothing where the Day counts differ", () => {
    const less = own([], 9);
    const every = { unit: "calendarDays" } as const;
    const exceptHolidays = {
      ...every,
      dayCount: { days: "exceptHolidays" },
    } as const;

    expect(
      stepsGiveLess({ ...less, ...exceptHolidays }, { ...japan, ...every }),
    ).toEqual([]);
    expect(
      stepsGiveLess(
        { ...less, ...exceptHolidays },
        { ...japan, ...exceptHolidays },
      ),
    ).toEqual([
      "before any Step, 9 calendar days here and 10 calendar days there",
    ]);
  });
});
