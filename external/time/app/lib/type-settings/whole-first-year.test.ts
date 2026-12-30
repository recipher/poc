import { describe, expect, it } from "vitest";

import { noCarryOver, type PerLeaveYear, type TypeSettings } from "../policies";
import {
  changeValueOf,
  entryOfRows,
  readSettings,
  rowsOfEntry,
  settingsOfChange,
  settingsValues,
} from "./index";

const newId = () => "new";
const settingsOf = (of: Partial<PerLeaveYear>): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance: 25,
    carryOver: noCarryOver,
    ...of,
  },
});
const read = (settings: TypeSettings) =>
  readSettings(settingsValues(settings, "days"), newId);

describe("the whole first Leave year for joiners", () => {
  it.each([
    { wholeFirstYear: true },
    { wholeFirstYear: false },
    {},
    { wholeFirstYear: true, unit: "calendarDays" as const },
  ])("comes back as it was set, from its form and its rows: %o", (of) => {
    const settings = settingsOf(of);
    expect(read(settings)).toEqual({ ok: true, settings });
    expect(entryOfRows(rowsOfEntry(settings, "days"))).toEqual(settings);
    expect(changeValueOf(settings, "days")).toEqual({
      ...(changeValueOf(
        settingsOf({ unit: of.unit ?? "days" }),
        "days",
      ) as object),
      ...("wholeFirstYear" in of && { wholeFirstYear: of.wholeFirstYear }),
    });
    expect(settingsOfChange(changeValueOf(settings, "days"))).toMatchObject({
      counting:
        "wholeFirstYear" in of ? { wholeFirstYear: of.wholeFirstYear } : {},
    });
  });

  it("is refused with monthly Accrual, by its own field", () => {
    expect(
      read(settingsOf({ wholeFirstYear: true, accrual: "monthly" })),
    ).toEqual({
      ok: false,
      errors: {
        wholeFirstYear:
          "Joiners get the whole first Leave year only where the Allowance is given upfront, not monthly",
      },
    });
    expect(
      read(settingsOf({ wholeFirstYear: false, accrual: "monthly" })).ok,
    ).toBe(true);
  });

  it("is refused of a Type counted another way", () => {
    expect(
      readSettings(
        {
          counts: "rolling",
          unit: "days",
          backdating: "none",
          allowance: "5",
          rollingLength: "12",
          rollingLengthUnit: "months",
          rollingRuns: "backward",
          wholeFirstYear: "on",
        },
        newId,
      ),
    ).toMatchObject({ ok: false, errors: { counts: expect.any(String) } });
  });
});

describe("an amount for each full month of the first Leave year", () => {
  const byMonth = (amount: number, most: number) => ({
    wholeFirstYear: false,
    firstYearByMonth: { amount, most },
  });

  it.each([
    byMonth(2, 20),
    byMonth(1.5, 1.5),
    { ...byMonth(3, 25), unit: "calendarDays" as const },
    { ...byMonth(930, 9600), unit: "hours" as const, allowance: 10560 },
  ])("comes back from its form, its rows and a Change: %o", (of) => {
    const settings = settingsOf(of);
    expect(read(settings)).toEqual({ ok: true, settings });
    expect(entryOfRows(rowsOfEntry(settings, "days"))).toEqual(settings);
    expect(changeValueOf(settings, "days")).toMatchObject({
      firstYearByMonth: of.firstYearByMonth,
    });
    expect(settingsOfChange(changeValueOf(settings, "days"))).toMatchObject({
      counting: {
        wholeFirstYear: false,
        firstYearByMonth: of.firstYearByMonth,
      },
    });
  });

  it("reads as a share once the server a deploy behind has put the Type in hours", () => {
    const { columns, beside } = rowsOfEntry(settingsOf(byMonth(2, 20)), "days");
    expect(
      entryOfRows({
        columns: {
          ...columns,
          unit: "hours",
          allowance: null,
          allowanceMinutes: 9600,
        },
        beside,
      }),
    ).toMatchObject({ counting: { wholeFirstYear: false } });
    expect(
      entryOfRows({
        columns: { ...columns, wholeFirstYear: true },
        beside,
      }),
    ).toEqual(settingsOf({ wholeFirstYear: true }));
  });

  it.each([
    [
      byMonth(0, 20),
      {
        firstYearMonthAmount:
          "Give whole or half days, more than 0 and up to 366",
      },
    ],
    [
      byMonth(2, 1),
      { firstYearMost: "Give at least the amount for one month" },
    ],
    [
      byMonth(1.25, 20),
      {
        firstYearMonthAmount:
          "Give whole or half days, more than 0 and up to 366",
      },
    ],
    [
      { ...byMonth(2, 20), accrual: "monthly" as const },
      {
        wholeFirstYear:
          "Joiners get an amount for each full month only where the Allowance is given upfront, not monthly",
      },
    ],
  ])("is refused by its own field: %o", (of, errors) => {
    expect(read(settingsOf(of))).toEqual({ ok: false, errors });
  });

  it("is refused beside the whole, and of a Type counted another way", () => {
    expect(
      read(settingsOf({ ...byMonth(2, 20), wholeFirstYear: true })),
    ).toMatchObject({
      ok: false,
      errors: { wholeFirstYear: expect.any(String) },
    });
    expect(
      readSettings(
        {
          counts: "rolling",
          unit: "days",
          backdating: "none",
          allowance: "5",
          rollingLength: "12",
          rollingLengthUnit: "months",
          rollingRuns: "backward",
          firstYearByMonth: "on",
        },
        newId,
      ),
    ).toMatchObject({ ok: false, errors: { counts: expect.any(String) } });
  });
});
