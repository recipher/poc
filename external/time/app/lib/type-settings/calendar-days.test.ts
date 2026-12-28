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

  it("takes whole days alone", () => {
    expect(read({ allowance: 30.5 })).toMatchObject({
      ok: false,
      errors: { allowance: expect.any(String) as string },
    });
  });

  it.each<[string, Partial<PerLeaveYear>]>([
    ["monthly Accrual", { accrual: "monthly" }],
    [
      "Carry-over",
      {
        carryOver: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: null }] },
      },
    ],
    [
      "a deficit carried",
      { carryOver: { ...noCarryOver, deficitCarries: true } },
    ],
  ])("is refused %s", (_, of) => {
    expect(read(of)).toMatchObject({
      ok: false,
      errors: { unit: expect.stringContaining("calendar days") as string },
    });
  });

  it("isn't taken for a Type that doesn't count or counts per Rolling period", () => {
    const sent = settingsValues(settings, "days");
    for (const counts of ["none", "rolling"]) {
      expect(readSettings({ ...sent, counts }, newId)).toMatchObject({
        ok: false,
        errors: { unit: expect.any(String) as string },
      });
    }
  });
});
