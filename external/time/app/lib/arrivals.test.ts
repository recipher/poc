// @vitest-environment node
import { describe, expect, it } from "vitest";

import { arrivalLessThan, windowExampleText, windowOf } from "./arrivals.ts";
import type { ArrivalSetting, WindowSetting } from "./policies.ts";

// A Type counted per Arrival, as a Policy sets it: its Window by dates,
// and where an Account Policy gives less than its Country's.

const closes = (
  count: number,
  unit: WindowSetting["closes"]["unit"],
  opensWeeksBefore = 0,
): WindowSetting => ({ opensWeeksBefore, closes: { count, unit } });

describe("an Arrival's Window", () => {
  it("opens some weeks before the date, or on it", () => {
    expect(windowOf("2027-03-10", closes(1, "years", 11)).first).toBe(
      "2026-12-23",
    );
    expect(windowOf("2027-03-10", closes(1, "years")).first).toBe("2027-03-10");
  });

  it("ends the day before the anniversary, in weeks, months or years", () => {
    expect(windowOf("2027-03-10", closes(52, "weeks")).last).toBe("2028-03-07");
    expect(windowOf("2027-03-10", closes(18, "months")).last).toBe(
      "2028-09-09",
    );
    expect(windowOf("2027-03-10", closes(1, "years")).last).toBe("2028-03-09");
    expect(windowOf("2027-03-10", closes(18, "years")).last).toBe("2045-03-09");
  });

  it("ends right for month ends and leap days, as a Carry-over's expiry does", () => {
    expect(windowOf("2027-01-31", closes(1, "months")).last).toBe("2027-02-27");
    expect(windowOf("2028-01-31", closes(1, "months")).last).toBe("2028-02-28");
    expect(windowOf("2028-02-29", closes(1, "years")).last).toBe("2029-02-27");
    expect(windowOf("2028-02-29", closes(4, "years")).last).toBe("2032-02-28");
  });

  it("is said as an example in dates for a child due 10 March 2027", () => {
    expect(windowExampleText(closes(1, "years", 11))).toBe(
      "For a child due 10 Mar 2027, leave may be taken from 23 Dec 2026 to 9 Mar 2028.",
    );
  });
});

describe("an Account Policy giving less than its Country's", () => {
  const country: ArrivalSetting = {
    unit: "weeks",
    allowance: 52,
    allowanceForSeveral: null,
    window: closes(1, "years", 11),
    mostBlocks: 2,
  };

  it("says nothing when it gives as much or more", () => {
    expect(arrivalLessThan(country, country)).toEqual([]);
    expect(
      arrivalLessThan(
        {
          ...country,
          allowance: null,
          window: closes(2, "years", 12),
          mostBlocks: null,
        },
        country,
      ),
    ).toEqual([]);
    expect(
      arrivalLessThan(
        { ...country, window: closes(12, "months", 11) },
        country,
      ),
    ).toEqual([]);
  });

  it("says how: the Allowance, the Window's opening and close, and the Blocks", () => {
    expect(
      arrivalLessThan(
        {
          ...country,
          allowance: 39,
          window: closes(26, "weeks", 2),
          mostBlocks: 1,
        },
        country,
      ),
    ).toEqual([
      "39 weeks, not 52 weeks",
      "opens 2 weeks before, not 11 weeks before",
      "closes 26 weeks after, not 1 year after",
      "up to 1 Block, not up to 2 Blocks",
    ]);
    expect(
      arrivalLessThan(
        { ...country, allowance: 52 },
        { ...country, allowance: null },
      ),
    ).toEqual(["52 weeks, not no limit but the Window"]);
  });

  it("says the Allowance for two or more children when it's less", () => {
    expect(
      arrivalLessThan(
        { ...country, allowanceForSeveral: 60 },
        { ...country, allowanceForSeveral: 70 },
      ),
    ).toEqual(["60 weeks for two or more children, not 70 weeks"]);
    expect(
      arrivalLessThan(country, { ...country, allowanceForSeveral: 70 }),
    ).toEqual(["52 weeks for two or more children, not 70 weeks"]);
  });

  it("says the Allowances can't be compared where the units differ", () => {
    expect(
      arrivalLessThan({ ...country, unit: "days", allowance: 300 }, country),
    ).toEqual([
      "counts in Working days, not weeks, so the Allowances can’t be compared",
    ]);
  });
});
