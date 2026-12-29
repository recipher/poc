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

// Whether a Type gives joiners the whole first Leave year: sent by its form,
// stored and recorded as it's set, and refused with monthly Accrual.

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
