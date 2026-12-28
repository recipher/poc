import { describe, expect, it } from "vitest";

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

// Whether a Type scales up for more than full-time: sent by its form beside
// pro-rating, stored and recorded as it's set.

const newId = () => "new";
const settingsOf = (of: Partial<PerLeaveYear>): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance: 20,
    carryOver: noCarryOver,
    ...of,
  },
});
const read = (settings: TypeSettings) =>
  readSettings(settingsValues(settings, "days"), newId);

describe("scaling an Allowance up", () => {
  it.each([
    { proRate: true, scalesUp: true },
    { proRate: true, scalesUp: false },
    { scalesUp: true },
    { scalesUp: true, unit: "hours" as const, allowance: 9600 },
    {},
  ])("comes back as it was set, from its form and its rows: %o", (of) => {
    const settings = settingsOf(of);
    expect(read(settings)).toEqual({ ok: true, settings });
    expect(entryOfRows(rowsOfEntry(settings, "days"))).toEqual(settings);
    expect(settingsOfChange(changeValueOf(settings, "days"))).toMatchObject({
      counting: "scalesUp" in of ? { scalesUp: of.scalesUp } : {},
    });
    if (!("scalesUp" in of)) {
      expect(changeValueOf(settings, "days")).not.toHaveProperty("scalesUp");
    }
  });

  it("goes unsaid where it isn't pro-rated, or is in calendar days", () => {
    expect(read(settingsOf({ proRate: false, scalesUp: true }))).toEqual({
      ok: true,
      settings: settingsOf({ proRate: false }),
    });
    expect(read(settingsOf({ unit: "calendarDays", scalesUp: true }))).toEqual({
      ok: true,
      settings: settingsOf({ unit: "calendarDays" }),
    });
  });

  it("is refused of a Type counted another way", () => {
    expect(
      readSettings(
        {
          counts: "rolling",
          unit: "days",
          backdating: "none",
          rollingAllowance: "5",
          rollingLength: "12",
          rollingLengthUnit: "months",
          rollingRuns: "backward",
          scalesUp: "on",
        },
        newId,
      ),
    ).toMatchObject({ ok: false, errors: { counts: expect.any(String) } });
  });

  it("is said in a Change only where it means something", () => {
    expect(entrySummary(settingsOf({ scalesUp: true }))).toContain(
      ", more than the allowance above full-time",
    );
    expect(entrySummary(settingsOf({ scalesUp: false }))).toContain(
      ", never more than the allowance",
    );
    expect(
      entrySummary(settingsOf({ proRate: false, scalesUp: true })),
    ).not.toContain("above full-time");
    expect(entrySummary(settingsOf({}))).not.toContain("the allowance");
  });
});
