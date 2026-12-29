import { describe, expect, it } from "vitest";

import { type PolicyLayer, resolveType } from "../effective-policy";
import {
  entrySummary,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
  type WholeLastYearFrom,
} from "../policies";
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
    allowance: 20,
    carryOver: noCarryOver,
    ...of,
  },
});
const read = (settings: TypeSettings) =>
  readSettings(settingsValues(settings, "days"), newId);

describe("the whole last Leave year for leavers", () => {
  it.each([
    { wholeLastYearFrom: "off" as const },
    { wholeLastYearFrom: "first" as const },
    { wholeLastYearFrom: "third" as const },
    {},
  ])("comes back as it was set, from its form and its rows: %o", (of) => {
    const settings = settingsOf(of);
    expect(read(settings)).toEqual({ ok: true, settings });
    expect(entryOfRows(rowsOfEntry(settings, "days"))).toEqual(settings);
    expect(changeValueOf(settings, "days")).toEqual({
      ...(changeValueOf(settingsOf({}), "days") as object),
      ...of,
    });
    const counting = settingsOfChange(changeValueOf(settings, "days"))!
      .counting as PerLeaveYear;
    expect(counting.wholeLastYearFrom).toBe(of.wholeLastYearFrom);
  });

  it("is refused where it's none of its choices, with monthly Accrual, or of a Type counted another way", () => {
    const sent = settingsValues(settingsOf({}), "days");
    expect(
      readSettings({ ...sent, wholeLastYearFrom: "fourth" }, newId),
    ).toEqual({
      ok: false,
      errors: {
        wholeLastYearFrom:
          "Choose off, or the first, second or third Leave year",
      },
    });
    expect(
      read(settingsOf({ wholeLastYearFrom: "second", accrual: "monthly" })),
    ).toEqual({
      ok: false,
      errors: {
        wholeLastYearFrom:
          "Leavers get the whole last Leave year only where the Allowance is given upfront, not monthly",
      },
    });
    expect(
      read(settingsOf({ wholeLastYearFrom: "off", accrual: "monthly" })).ok,
    ).toBe(true);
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
          wholeLastYearFrom: "first",
        },
        newId,
      ),
    ).toMatchObject({ ok: false, errors: { counts: expect.any(String) } });
  });

  it("is said in a Policy's summary only where it's set, and not while monthly", () => {
    expect(entrySummary(settingsOf({ wholeLastYearFrom: "first" }))).toMatch(
      /, leavers get the whole last Leave year$/,
    );
    expect(entrySummary(settingsOf({ wholeLastYearFrom: "second" }))).toMatch(
      /, leavers get the whole last Leave year from their second Leave year$/,
    );
    expect(entrySummary(settingsOf({ wholeLastYearFrom: "off" }))).toMatch(
      /, leavers get a share of the last Leave year$/,
    );
    for (const of of [
      {},
      { wholeLastYearFrom: "first", accrual: "monthly" },
    ] as const) {
      expect(entrySummary(settingsOf(of))).not.toMatch(/leavers/i);
    }
  });

  it("is the layer above's where a Policy leaves it, and may be started elsewhere or turned off", () => {
    const layer = (
      country: string | null,
      accountId: string | null,
      own: WholeLastYearFrom | undefined,
      of: Partial<PerLeaveYear> = {},
    ): PolicyLayer => ({
      id: `${country} ${accountId}`,
      country,
      region: null,
      accountId,
      leaveYear: null,
      entries: {
        annual: settingsOf({ ...(own && { wholeLastYearFrom: own }), ...of }),
      },
    });
    const comesTo = (...stack: PolicyLayer[]) =>
      (resolveType(stack, "annual")!.settings.counting as PerLeaveYear)
        .wholeLastYearFrom;
    const byDefault = layer(null, null, "second");
    const account = layer("PT", "one", undefined);

    expect(comesTo(byDefault, layer("PT", null, undefined))).toBe("second");
    expect(comesTo(byDefault, layer("PT", null, "first"), account)).toBe(
      "first",
    );
    expect(comesTo(byDefault, layer("PT", null, "off"))).toBe("off");
    expect(comesTo(byDefault, layer("PT", null, "off"), account)).not.toBe(
      "second",
    );
    // One that earns it monthly passes it on, though it means nothing there.
    expect(
      comesTo(
        byDefault,
        layer("PT", null, undefined, { accrual: "monthly" }),
        layer("PT", "one", undefined, { accrual: "upfront" }),
      ),
    ).toBe("second");
  });
});
