// @vitest-environment node
import type { SnapshotHoliday } from "@poc/events";
import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import { describe, expect, it } from "vitest";

import { effectivePolicy, type PolicyLayer } from "./effective-policy.ts";
import {
  floatingHolidaysCount,
  floatingOf,
  type HeldHolidays,
} from "./floating-holidays.ts";
import {
  doesNotCount,
  noCarryOver,
  type Counting,
  type Holidays,
  type Type,
  type TypeSettings,
} from "./policies.ts";
import { yearFrom } from "../test/leave-years.ts";

// Floating Holidays (ADR 0078): as many days as a Worker has Holidays in a
// Leave year, worked out when read.

const year2026 = yearFrom({ day: 1, month: 1 }, 2026).bounds;
const always = { startDate: "2020-01-01" };

const holiday = (
  name: string,
  date: string,
  { observed, regions = [] }: { observed?: string; regions?: string[] } = {},
): SnapshotHoliday => ({
  name,
  date,
  ...(observed ? { observed } : {}),
  regions,
});

/** A GB Worker in `region`, holding `holidays` as GB's 2026. */
const gb = (
  holidays: SnapshotHoliday[],
  {
    region = null,
    workingWeek = mondayToFriday,
    country = "GB",
  }: {
    region?: string | null;
    workingWeek?: readonly (1 | 2 | 3 | 4 | 5 | 6 | 7)[];
    country?: string;
  } = {},
): HeldHolidays => ({
  worker: { country: "GB", region },
  workingWeek,
  countryYears: [{ country, year: 2026, holidays }],
});

describe("The Floating Holidays count", () => {
  it("is the Worker's Holidays in the Leave year, on a day of their Working week", () => {
    const held = gb([
      holiday("New Year's Day", "2026-01-01"), // Thursday
      holiday("Good Friday", "2026-04-03"),
      holiday("A Saturday one", "2026-06-13"),
    ]);
    expect(floatingHolidaysCount(held, year2026, always)).toBe(2);
  });

  it("counts each Holiday by its observed date, once", () => {
    // Christmas on a Friday; Boxing Day on a Saturday, observed Monday.
    const held = gb([
      holiday("Christmas Day", "2026-12-25"),
      holiday("Boxing Day", "2026-12-26", { observed: "2026-12-28" }),
      holiday("Another name for Christmas", "2026-12-25"),
    ]);
    expect(floatingHolidaysCount(held, year2026, always)).toBe(2);
  });

  it("counts by the Working week, not Monday to Friday", () => {
    const held = gb(
      [
        holiday("A Friday", "2026-04-03"),
        holiday("A Sunday", "2026-04-05"),
        holiday("A Monday", "2026-04-06"),
      ],
      { workingWeek: [7, 1, 2, 3, 4] },
    );
    expect(floatingHolidaysCount(held, year2026, always)).toBe(2);
  });

  it("counts the Country's Holidays and the Worker's own Region's alone", () => {
    const holidays = [
      holiday("New Year's Day", "2026-01-01"),
      holiday("Second Day of the New Year", "2026-01-02", {
        regions: ["GB-SCT"],
      }),
      holiday("Easter Monday", "2026-04-06", {
        regions: ["GB-ENG", "GB-NIR", "GB-WLS"],
      }),
    ];
    expect(
      floatingHolidaysCount(
        gb(holidays, { region: "GB-SCT" }),
        year2026,
        always,
      ),
    ).toBe(2);
    expect(
      floatingHolidaysCount(
        gb(holidays, { region: "GB-ENG" }),
        year2026,
        always,
      ),
    ).toBe(2);
    expect(floatingHolidaysCount(gb(holidays), year2026, always)).toBe(1);
  });

  it("counts no other Country's Holidays", () => {
    const held = gb([holiday("Fête nationale", "2026-07-14")], {
      country: "FR",
    });
    expect(floatingHolidaysCount(held, year2026, always)).toBe(0);
  });

  it("counts only the Leave year's, across calendar years", () => {
    const held: HeldHolidays = {
      worker: { country: "GB", region: null },
      workingWeek: mondayToFriday,
      countryYears: [
        {
          country: "GB",
          year: 2026,
          holidays: [
            holiday("Good Friday", "2026-04-03"),
            holiday("Christmas Day", "2026-12-25"),
          ],
        },
        {
          country: "GB",
          year: 2027,
          holidays: [
            holiday("New Year's Day", "2027-01-01"),
            holiday("Good Friday", "2027-03-26"),
            holiday("Easter Monday", "2027-03-29"),
            holiday("Early May", "2027-05-03"),
          ],
        },
      ],
    };
    // 1 April 2026 to 31 March 2027.
    expect(
      floatingHolidaysCount(
        held,
        yearFrom({ day: 1, month: 4 }, 2026).bounds,
        always,
      ),
    ).toBe(5);
  });

  it("counts exactly from the Start date, not pro rata, the Start date itself included", () => {
    const held = gb([
      holiday("Good Friday", "2026-04-03"),
      holiday("Christmas Day", "2026-12-25"),
      holiday("Boxing Day", "2026-12-26", { observed: "2026-12-28" }),
    ]);
    expect(
      floatingHolidaysCount(held, year2026, { startDate: "2026-12-01" }),
    ).toBe(2);
    expect(
      floatingHolidaysCount(held, year2026, { startDate: "2026-12-28" }),
    ).toBe(1);
    expect(
      floatingHolidaysCount(held, year2026, { startDate: "2027-01-01" }),
    ).toBe(0);
  });

  it("counts exactly to the Leaving date, the Leaving date itself included", () => {
    const held = gb([
      holiday("New Year's Day", "2026-01-01"),
      holiday("Good Friday", "2026-04-03"),
      holiday("Christmas Day", "2026-12-25"),
    ]);
    expect(
      floatingHolidaysCount(held, year2026, {
        ...always,
        leavingDate: "2026-04-03",
      }),
    ).toBe(2);
    expect(
      floatingHolidaysCount(held, year2026, {
        ...always,
        leavingDate: "2026-04-02",
      }),
    ).toBe(1);
    expect(
      floatingHolidaysCount(held, year2026, {
        startDate: "2026-02-01",
        leavingDate: "2026-12-24",
      }),
    ).toBe(1);
  });

  it("is none for a year with no Country-year held", () => {
    expect(
      floatingHolidaysCount(
        gb([holiday("Good Friday", "2026-04-03")]),
        yearFrom({ day: 1, month: 1 }, 2027).bounds,
        always,
      ),
    ).toBe(0);
  });
});

describe("The Type Floating Holidays join", () => {
  const annual: Type = {
    id: "annual",
    name: "Annual leave",
    family: "leave",
    archived: false,
  };
  const sickness: Type = {
    id: "sickness",
    name: "Sickness",
    family: "absence",
    archived: false,
  };
  const settings = (counting: Counting): TypeSettings => ({
    approval: true,
    backdating: "none",
    counting,
  });
  const held = gb([holiday("Good Friday", "2026-04-03")]);
  const under = (
    holidays: Holidays | null,
    { types = [annual, sickness] }: { types?: Type[] } = {},
  ) => {
    const policy: PolicyLayer = {
      id: "default",
      country: null,
      region: null,
      accountId: null,
      leaveYear: { day: 1, month: 1 },
      entries: {
        annual: settings({
          per: "leaveYear",
          allowance: 25,
          carryOver: noCarryOver,
        }),
        sickness: settings(doesNotCount),
      },
      holidays,
    };
    return floatingOf(
      effectivePolicy({
        policies: [policy],
        types,
        worker: { country: "GB", region: null, accountId: null },
        accountArchived: false,
      }),
      held,
    );
  };

  it("is the Type the Effective Policy floats them into", () => {
    expect(under({ kind: "floating", typeId: "annual" })).toEqual({
      typeId: "annual",
      held,
    });
  });

  it("is none where Holidays are Fixed, or set by no Policy", () => {
    expect(under({ kind: "fixed" })).toBeUndefined();
    expect(under(null)).toBeUndefined();
  });

  it("is none where the Type doesn't count for the Worker, or is Archived", () => {
    expect(under({ kind: "floating", typeId: "sickness" })).toBeUndefined();
    expect(
      under(
        { kind: "floating", typeId: "annual" },
        { types: [{ ...annual, archived: true }, sickness] },
      ),
    ).toBeUndefined();
  });
});
