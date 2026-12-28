import { describe, expect, it } from "vitest";

import type { DayCount } from "../day-counts";
import {
  entrySummary,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../policies";
import {
  changeValueOf,
  entryOfRows,
  readSettings,
  rowsOfEntry,
  settingsOfChange,
  settingsValues,
} from "./index";

// A Type counted per Leave year in calendar days (ADR 0119): sent by its
// form, stored and recorded as it's set, and refused what it doesn't take.

const newId = () => "new";
const settings: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    allowance: 30,
    carryOver: noCarryOver,
  },
};
const counting = settings.counting as PerLeaveYear;
const read = (of: Partial<PerLeaveYear>) =>
  readSettings(
    settingsValues({ ...settings, counting: { ...counting, ...of } }, "days"),
    newId,
  );

describe("a Type per Leave year in calendar days", () => {
  it("comes back as it was set, from its form, its rows and its Change", () => {
    expect(read({})).toEqual({ ok: true, settings });
    expect(entryOfRows(rowsOfEntry(settings, "days"))).toEqual(settings);
    expect(settingsOfChange(changeValueOf(settings, "days"))).toEqual(settings);
  });

  it.each<DayCount>([
    { days: "exceptHolidays" },
    { days: "exceptHolidaysAndRestDay", restDay: 5 },
  ])("comes back with its Day count: %o", (dayCount) => {
    const set: TypeSettings = {
      ...settings,
      counting: { ...counting, dayCount },
    };

    expect(read({ dayCount })).toEqual({ ok: true, settings: set });
    expect(entryOfRows(rowsOfEntry(set, "days"))).toEqual(set);
    expect(settingsOfChange(changeValueOf(set, "days"))).toEqual(set);
  });

  it("goes without the Day count it had once it's in Working days", () => {
    const set: TypeSettings = {
      ...settings,
      counting: {
        ...counting,
        unit: "days",
        dayCount: { days: "exceptHolidays" },
      },
    };

    expect(rowsOfEntry(set, "days").columns.dayCount).toBeNull();
    expect(
      read({ unit: "days", dayCount: { days: "exceptHolidays" } }),
    ).toEqual({
      ok: true,
      settings: { ...settings, counting: { ...counting, unit: "days" } },
    });
  });

  it("counts every day where every day is sent, and Sunday is its rest day where none is", () => {
    const sent = settingsValues(settings, "days");
    const said = (fields: Record<string, string>) => {
      const result = readSettings({ ...sent, ...fields }, newId);
      return result.ok
        ? (result.settings.counting as PerLeaveYear).dayCount
        : result.errors;
    };

    expect(said({ dayCount: "every" })).toBeUndefined();
    expect(said({ dayCount: "exceptHolidaysAndRestDay" })).toEqual({
      days: "exceptHolidaysAndRestDay",
      restDay: 7,
    });
    expect(said({ dayCount: "weekdays" })).toHaveProperty("dayCount");
    expect(
      said({ dayCount: "exceptHolidaysAndRestDay", restDay: "8" }),
    ).toHaveProperty("restDay");
  });

  it("is said in a sentence with the days it counts, its unit left to the layers above or not", () => {
    const dayCount: DayCount = { days: "exceptHolidaysAndRestDay", restDay: 7 };
    const inherits: PerLeaveYear = {
      per: "leaveYear",
      allowance: 30,
      carryOver: noCarryOver,
    };
    for (const own of [counting, inherits]) {
      const change = changeValueOf(
        { ...settings, counting: { ...own, dayCount } },
        "calendarDays",
      );

      expect(entrySummary(settingsOfChange(change))).toContain(
        "30 calendar days a year, approval in advance, no backdating, counting every day except Holidays and Sundays",
      );
    }
    expect(entrySummary(settings)).toContain("counting every day");
  });

  it("takes whole days alone", () => {
    expect(read({ allowance: 30.5 })).toMatchObject({
      ok: false,
      errors: { allowance: expect.any(String) as string },
    });
  });

  it.each<[string, Partial<PerLeaveYear>]>([
    [
      "monthly Accrual, and what pauses it",
      { accrual: "monthly", pausedBy: ["unpaid"] },
    ],
    [
      "Steps",
      {
        allowance: 15,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 72, allowance: 16 }],
        },
      },
    ],
    [
      "Tiers, a deficit carried and Protected days",
      {
        carryOver: {
          tiers: [
            { cap: 5, expiryMonths: 3 },
            { cap: 10, expiryMonths: 12 },
          ],
          deficitCarries: true,
          protectedBy: [{ typeId: "sickness", expiryMonths: 18 }],
        },
      },
    ],
  ])("comes back with %s", (_, of) => {
    const whole = { ...settings, counting: { ...counting, ...of } };

    expect(read(of)).toEqual({ ok: true, settings: whole });
    expect(entryOfRows(rowsOfEntry(whole, "days"))).toEqual(whole);
    expect(settingsOfChange(changeValueOf(whole, "days"))).toEqual(whole);
  });

  it("carries over whole days alone, in either Tier", () => {
    const tiers = (first: number, second: number) => ({
      carryOver: {
        ...noCarryOver,
        tiers: [
          { cap: first, expiryMonths: 3 },
          { cap: second, expiryMonths: 12 },
        ] as const,
      },
    });
    const inWholeDays = expect.stringContaining(
      "whole calendar days",
    ) as string;

    expect(read(tiers(2.5, 5))).toMatchObject({
      ok: false,
      errors: { carryOverCap: inWholeDays },
    });
    expect(read(tiers(5, 0))).toMatchObject({
      ok: false,
      errors: { secondTierCap: inWholeDays },
    });
  });

  it("is refused a Step in half days", () => {
    expect(
      read({
        allowance: 15,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 72, allowance: 16.5 }],
        },
      }),
    ).toMatchObject({ ok: false });
  });

  it("is refused Scheduling rules", () => {
    expect(
      read({
        schedulingRules: [
          { kind: "mostInOneBlock", length: { amount: 10, unit: "days" } },
        ],
      }),
    ).toMatchObject({
      ok: false,
      errors: { unit: expect.stringContaining("calendar days") as string },
    });
  });
});

const perRolling: TypeSettings = {
  ...settings,
  counting: {
    per: "rolling",
    unit: "calendarDays",
    allowance: 120,
    length: { count: 12, unit: "months" },
    runs: "forward",
    proRate: false,
  },
};
const uncounted: TypeSettings = {
  ...settings,
  counting: { per: "none", unit: "calendarDays" },
};

describe.each([
  ["per Rolling period", perRolling],
  ["that doesn't count", uncounted],
])("a Type %s in calendar days", (_, of) => {
  const having = (counting: object) =>
    ({ ...of, counting: { ...of.counting, ...counting } }) as TypeSettings;

  it.each<{ dayCount?: DayCount }>([
    {},
    { dayCount: { days: "exceptHolidays" } },
    { dayCount: { days: "exceptHolidaysAndRestDay", restDay: 5 } },
  ])("comes back as it was set, with its Day count: %o", (dayCount) => {
    const set = having(dayCount);

    expect(readSettings(settingsValues(set, "days"), newId)).toEqual({
      ok: true,
      settings: set,
    });
    expect(entryOfRows(rowsOfEntry(set, "days"))).toEqual(set);
    expect(settingsOfChange(changeValueOf(set, "days"))).toEqual(set);
  });

  it("keeps its Day count where its unit is left to the layers above", () => {
    const set = having({ dayCount: { days: "exceptHolidays" } });
    delete (set.counting as { unit?: unknown }).unit;

    expect(readSettings(settingsValues(set, "calendarDays"), newId)).toEqual({
      ok: true,
      settings: set,
    });
    expect(entryOfRows(rowsOfEntry(set, "calendarDays"))).toEqual(set);
    expect(
      entrySummary(settingsOfChange(changeValueOf(set, "calendarDays"))),
    ).toMatch(/calendar days.*counting every day except Holidays/);
  });

  it("goes without the Day count it had once it's in Working days", () => {
    const set = having({ unit: "days", dayCount: { days: "exceptHolidays" } });

    expect(rowsOfEntry(set, "days").columns.dayCount).toBeNull();
    expect(readSettings(settingsValues(set, "days"), newId)).toEqual({
      ok: true,
      settings: having({ unit: "days" }),
    });
  });
});

describe("what a Type in calendar days says", () => {
  it("is its Day count beside what it gives, and nothing of pro-rating", () => {
    expect(entrySummary(perRolling)).toBe(
      "120 calendar days in 12 months from the first day taken, approval in advance, no backdating, counting every day",
    );
    expect(entrySummary(uncounted)).toBe(
      "Doesn’t count, in calendar days, approval in advance, no backdating, counting every day",
    );
  });

  it("is whole days per Rolling period, never pro-rated, whatever's sent", () => {
    const sent = settingsValues(perRolling, "days");

    expect(
      readSettings({ ...sent, rollingAllowance: "7.5" }, newId),
    ).toMatchObject({
      ok: false,
      errors: { rollingAllowance: expect.any(String) as string },
    });
    expect(readSettings({ ...sent, proRate: "on" }, newId)).toEqual({
      ok: true,
      settings: perRolling,
    });
  });
});
