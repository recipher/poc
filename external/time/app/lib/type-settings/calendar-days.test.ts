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
