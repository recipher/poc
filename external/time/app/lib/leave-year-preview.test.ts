// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { PolicyLayer } from "./effective-policy.ts";
import { previewedTypesIn, previewedYearsOf } from "./leave-year-preview.ts";
import {
  doesNotCount,
  noCarryOver,
  type PerLeaveYear,
  type Type,
  type TypeSettings,
} from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";

// What the Leave year dialog shows of someone's first four Leave years (ADR
// 0104), by the statutes' amounts.

const byStart: LeaveYear = { from: "startDate", months: 0 };
const january: LeaveYear = { day: 1, month: 1 };

const counted = (more: Partial<PerLeaveYear>): PerLeaveYear => ({
  per: "leaveYear",
  allowance: 25,
  carryOver: noCarryOver,
  ...more,
});

const southKorea = counted({
  allowance: 15,
  steps: {
    countFrom: "reachedIn",
    list: [
      { months: 36, allowance: 16 },
      { months: 60, allowance: 17 },
    ],
  },
});

/** Each previewed Leave year as the dialog shows it. */
const shown = (
  leaveYear: LeaveYear,
  startDate: string,
  counting?: PerLeaveYear,
) =>
  previewedYearsOf({ leaveYear, startDate, counting }).map(
    ({ dates, amount, why }) => [dates, amount, why],
  );

describe("someone's first four Leave years", () => {
  it("run from their Start date, South Korea's first Step in the fourth", () => {
    expect(shown(byStart, "2026-07-15", southKorea)).toEqual([
      ["15 Jul 2026 – 14 Jul 2027", "15 days", undefined],
      ["15 Jul 2027 – 14 Jul 2028", "15 days", undefined],
      ["15 Jul 2028 – 14 Jul 2029", "15 days", undefined],
      ["15 Jul 2029 – 14 Jul 2030", "16 days", "3 years on 15 Jul 2029"],
    ]);
  });

  it("start on the last day of February from a Start date of the 29th", () => {
    expect(shown(byStart, "2028-02-29").map(([dates]) => dates)).toEqual([
      "29 Feb 2028 – 27 Feb 2029",
      "28 Feb 2029 – 27 Feb 2030",
      "28 Feb 2030 – 27 Feb 2031",
      "28 Feb 2031 – 28 Feb 2032",
    ]);
  });

  it("begin with a part year where everyone's start on one day", () => {
    // 184 of 365 days: 7.56, rounded up to 8.
    expect(shown(january, "2026-07-01", southKorea)).toEqual([
      ["1 Jan 2026 – 31 Dec 2026", "8 days", "of 15 days, a part year"],
      ["1 Jan 2027 – 31 Dec 2027", "15 days", undefined],
      ["1 Jan 2028 – 31 Dec 2028", "15 days", undefined],
      ["1 Jan 2029 – 31 Dec 2029", "16 days", "3 years on 1 Jul 2029"],
    ]);
  });

  it("give a Step that counts from the next Leave year when it does", () => {
    const next = counted({
      ...southKorea,
      steps: {
        countFrom: "next",
        list: [{ months: 18, allowance: 16 }],
      },
    });
    expect(
      shown(byStart, "2026-07-15", next).map(([, ...rest]) => rest),
    ).toEqual([
      ["15 days", undefined],
      ["15 days", undefined],
      ["16 days", "1 year 6 months on 15 Jan 2028"],
      ["16 days", undefined],
    ]);
  });

  it("say both where a Step is reached in the part year", () => {
    const early = counted({
      allowance: 10,
      steps: { countFrom: "reachedIn", list: [{ months: 3, allowance: 12 }] },
    });
    // 184 of 365 days of 12: 6.05, rounded up to 6.5.
    expect(shown(january, "2026-07-01", early)[0]).toEqual([
      "1 Jan 2026 – 31 Dec 2026",
      "6.5 days",
      "of 12 days, a part year · 3 months on 1 Oct 2026",
    ]);
  });

  it("give nothing in one wholly in the Waiting period, by Japan's scheme", () => {
    const japan = counted({
      allowance: 10,
      waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
      steps: { countFrom: "reachedIn", list: [{ months: 18, allowance: 11 }] },
    });
    expect(
      shown({ from: "startDate", months: 6 }, "2026-04-01", japan),
    ).toEqual([
      ["1 Oct 2025 – 30 Sep 2026", "0 days", "in the Waiting period"],
      ["1 Oct 2026 – 30 Sep 2027", "10 days", undefined],
      ["1 Oct 2027 – 30 Sep 2028", "11 days", "1 year 6 months on 1 Oct 2027"],
      ["1 Oct 2028 – 30 Sep 2029", "11 days", undefined],
    ]);
  });

  it("say what a Waiting period cuts from a whole Leave year, which is no part year", () => {
    const waited = counted({
      allowance: 15,
      waitingPeriod: { length: 3, unit: "months", variant: "nothingUntilEnd" },
    });
    // From 15 October, 273 of 365 days: 11.22, rounded up to 11.5.
    expect(shown(byStart, "2026-07-15", waited).slice(0, 2)).toEqual([
      [
        "15 Jul 2026 – 14 Jul 2027",
        "11.5 days",
        "of 15 days, after the Waiting period",
      ],
      ["15 Jul 2027 – 14 Jul 2028", "15 days", undefined],
    ]);
    // A part year the wait cuts too: from 1 October, 92 of 365 days.
    expect(shown(january, "2026-07-01", waited)[0]).toEqual([
      "1 Jan 2026 – 31 Dec 2026",
      "4 days",
      "of 15 days, a part year after the Waiting period",
    ]);
    // Six months' wait, three of them into the second.
    const longer = counted({
      allowance: 10,
      waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
    });
    expect(
      shown({ from: "startDate", months: 3 }, "2026-04-01", longer)
        .slice(0, 2)
        .map(([, ...rest]) => rest),
    ).toEqual([
      ["0 days", "in the Waiting period"],
      ["7.5 days", "of 10 days, after the Waiting period"],
    ]);
  });

  it("are in hours for a Type that counts in them, and only dates for none", () => {
    expect(
      shown(
        byStart,
        "2026-07-15",
        counted({ unit: "hours", allowance: 9030 }),
      )[0],
    ).toEqual(["15 Jul 2026 – 14 Jul 2027", "150h 30m", undefined]);
    expect(shown(byStart, "2026-07-15")[0]).toEqual([
      "15 Jul 2026 – 14 Jul 2027",
      undefined,
      undefined,
    ]);
  });

  it("are none until a real date is typed", () => {
    for (const startDate of ["", "2026-02-30", "0026-07-15"]) {
      expect(shown(byStart, startDate, southKorea)).toEqual([]);
    }
  });
});

describe("the Types it can be of", () => {
  const type = (id: string, more: Partial<Type> = {}): Type => ({
    id,
    name: id,
    family: "leave",
    archived: false,
    ...more,
  });
  const settings = (counting: TypeSettings["counting"]): TypeSettings => ({
    approval: true,
    backdating: "none",
    counting,
  });

  it("are those the stack counts per Leave year, in their order, as it sets them", () => {
    const types = [
      type("annual"),
      type("old", { archived: true }),
      type("unpaid"),
      type("study"),
      type("withdrawn"),
    ];
    const stack: PolicyLayer[] = [
      {
        id: "default",
        country: null,
        region: null,
        accountId: null,
        leaveYear: january,
        entries: {
          annual: settings(counted({ allowance: 20 })),
          old: settings(counted({})),
          unpaid: settings(doesNotCount),
          study: settings(counted({ allowance: 3 })),
          withdrawn: settings(counted({})),
        },
      },
      {
        id: "country",
        country: "KR",
        region: null,
        accountId: null,
        leaveYear: null,
        entries: {
          annual: settings(southKorea),
          withdrawn: "withdrawn",
        },
      },
    ];
    expect(
      previewedTypesIn(stack, types).map(({ id, counting }) => [
        id,
        counting.allowance,
      ]),
    ).toEqual([
      ["annual", 15],
      ["study", 3],
    ]);
  });
});
