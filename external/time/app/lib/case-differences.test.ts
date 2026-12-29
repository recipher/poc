import { describe, expect, it } from "vitest";

import { caseDifferences, givesLess } from "./case-differences.ts";
import type { OccasionCase } from "./cases.ts";
import type { DayCount } from "./day-counts.ts";

const aCase = (
  name: string,
  allowance: number | null,
  rest: Partial<OccasionCase> = {},
): OccasionCase => ({
  name,
  allowance,
  deadline: null,
  mostBlocks: null,
  ...rest,
});
const inDays = (...cases: OccasionCase[]) => ({ unit: "days" as const, cases });
const listed = (...cases: OccasionCase[]) => ({
  unit: "days" as const,
  gives: { cases },
});
const oneAmount = (allowance: number | null) => ({
  unit: "days" as const,
  gives: { allowance, deadline: null, mostBlocks: null },
});
const startIn4Weeks = { by: "start", count: 4, unit: "weeks" } as const;

describe("how a list of Cases differs from the layer above's", () => {
  it("says what the layer above gives in place of each part that differs", () => {
    const { cases } = caseDifferences(
      inDays(
        aCase("Marriage", 15, { mostBlocks: 1 }),
        aCase("Moving home", 2, { deadline: startIn4Weeks }),
        aCase("Illness of a child", 3),
        aCase("Exam", 1),
      ),
      inDays(
        aCase("Marriage", 10, { deadline: startIn4Weeks }),
        aCase("Moving home", 2, { deadline: startIn4Weeks }),
        aCase("Illness of a child", null),
        aCase("Exam", 1, { mostBlocks: 2 }),
      ),
    );
    expect(cases.map(({ was }) => was)).toEqual([
      ["10 days", "start within 4 weeks", "any number of Blocks"],
      [],
      ["No fixed amount"],
      ["up to 2 Blocks"],
    ]);
    expect(cases.every(({ added }) => !added)).toBe(true);
  });

  it("goes by name, whatever its capitals or place, so a renamed Case is one added and one left out", () => {
    const { cases, leftOut } = caseDifferences(
      inDays(aCase("Wedding", 10), aCase("moving home", 2)),
      inDays(aCase("Moving home", 2), aCase("Marriage", 10)),
    );
    expect(cases).toMatchObject([
      { one: { name: "Wedding" }, added: true, was: [] },
      { one: { name: "moving home" }, added: false, was: [] },
    ]);
    expect(leftOut.map(({ name }) => name)).toEqual(["Marriage"]);
  });

  it("differs in another unit, but where neither fixes an amount or none is said yet", () => {
    const { cases } = caseDifferences(
      {
        unit: "weeks",
        cases: [
          aCase("Marriage", 2),
          aCase("Illness", null),
          { ...aCase("Exam", 1), allowance: undefined },
        ],
      },
      inDays(aCase("Marriage", 2), aCase("Illness", null), aCase("Exam", 1)),
    );
    expect(cases.map(({ was }) => was)).toEqual([["2 days"], [], []]);
  });
});

describe("where a Policy gives less than the layer above, either by Case", () => {
  it("names each Case that gives less, and counts those left out", () => {
    expect(
      givesLess(
        listed(
          aCase("Marriage", 5, { mostBlocks: 1 }),
          aCase("Exam", 4),
          aCase("New", 1),
        ),
        listed(
          aCase("Marriage", 10),
          aCase("Exam", 3),
          aCase("Moving home", 2),
        ),
      ),
    ).toEqual([
      "Marriage: 5 days, not 10 days, and up to 1 Block, not any number of Blocks",
      "1 of its Cases left out",
    ]);
  });

  it("says nothing of more, of a Case added, or of another order", () => {
    expect(
      givesLess(
        listed(aCase("Exam", 4), aCase("Marriage", null), aCase("New", 0)),
        listed(aCase("Marriage", 10), aCase("Exam", 3)),
      ),
    ).toEqual([]);
  });

  it("names 3 Cases at most, then how many more", () => {
    const five = (allowance: number) =>
      listed(
        ...["A", "B", "C", "D", "E"].map((name) => aCase(name, allowance)),
      );
    expect(givesLess(five(1), five(2))).toEqual([
      "A: 1 day, not 2 days",
      "B: 1 day, not 2 days",
      "C: 1 day, not 2 days",
      "2 more Cases",
    ]);
  });

  it("holds one amount against each Case the layer above lists, none left out", () => {
    expect(
      givesLess(
        oneAmount(5),
        listed(aCase("Marriage", 10), aCase("Exam", 1), aCase("Illness", null)),
      ),
    ).toEqual([
      "Marriage: 5 days, not 10 days",
      "Illness: 5 days, where it sets no fixed amount",
    ]);
  });

  it("holds each Case against the one amount the layer above gives", () => {
    expect(
      givesLess(listed(aCase("Marriage", 10), aCase("Exam", 1)), oneAmount(5)),
    ).toEqual(["Exam: 1 day, not 5 days"]);
  });

  it("compares one amount with one amount without naming a Case", () => {
    expect(givesLess(oneAmount(3), oneAmount(5))).toEqual([
      "3 days, not 5 days",
    ]);
  });

  it("doesn't compare amounts in another unit, or not said yet", () => {
    expect(
      givesLess({ ...listed(aCase("Exam", 1)), unit: "weeks" }, oneAmount(5)),
    ).toEqual([]);
    expect(
      givesLess(
        listed({ ...aCase("Exam", 1), allowance: undefined } as never),
        oneAmount(5),
      ),
    ).toEqual([]);
  });

  it("leaves the amounts out where the Day counts differ, by Case or not, and says the rest", () => {
    const inCalendarDays = <G>(given: G, dayCount?: DayCount) => ({
      ...given,
      unit: "calendarDays" as const,
      ...(dayCount && { dayCount }),
    });
    const exceptHolidays: DayCount = { days: "exceptHolidays" };
    const without = (restDay: 5 | 7): DayCount => ({
      days: "exceptHolidaysAndRestDay",
      restDay,
    });

    expect(
      givesLess(
        inCalendarDays(oneAmount(28), exceptHolidays),
        inCalendarDays(oneAmount(30)),
      ),
    ).toEqual([]);
    expect(
      givesLess(
        inCalendarDays(oneAmount(28), without(5)),
        inCalendarDays(oneAmount(30), without(7)),
      ),
    ).toEqual([]);
    expect(
      givesLess(
        inCalendarDays(oneAmount(28), exceptHolidays),
        inCalendarDays(oneAmount(30), exceptHolidays),
      ),
    ).toEqual(["28 calendar days, not 30 calendar days"]);
    expect(
      givesLess(
        inCalendarDays(listed(aCase("Marriage", 5, { mostBlocks: 1 }))),
        inCalendarDays(
          listed(aCase("Marriage", 10), aCase("Exam", 1)),
          exceptHolidays,
        ),
      ),
    ).toEqual([
      "Marriage: up to 1 Block, not any number of Blocks",
      "1 of its Cases left out",
    ]);
  });
});
