// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  allowanceOf,
  arrivalLeavesText,
  arrivalText,
  arrivalWindowOf,
  arrivalLessThan,
  countedText,
  outsideWindowOf,
  windowExampleText,
  windowOf,
  windowRefusalText,
} from "./arrivals.ts";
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

const setting = (over: Partial<ArrivalSetting> = {}): ArrivalSetting => ({
  unit: "weeks",
  allowance: 52,
  allowanceForSeveral: null,
  window: closes(1, "years", 11),
  mostBlocks: 1,
  ...over,
});

describe("an amount counted for an Arrival", () => {
  it("reads in weeks and days for leave counted in weeks, never rounded", () => {
    expect(countedText(12, "weeks")).toBe("1 week 5 days");
    expect(countedText(14, "weeks")).toBe("2 weeks");
    expect(countedText(1, "weeks")).toBe("1 day");
    expect(countedText(364, "weeks")).toBe("52 weeks");
    expect(countedText(-9, "weeks")).toBe("1 week 2 days");
  });

  it("reads in days for leave counted in Working days, halves included", () => {
    expect(countedText(10, "days")).toBe("10 days");
    expect(countedText(1, "days")).toBe("1 day");
    expect(countedText(2.5, "days")).toBe("2.5 days");
  });
});

describe("an Arrival", () => {
  it("is said by its kind, how many children and its date", () => {
    expect(
      arrivalText({
        kind: "birth",
        children: 1,
        expectedDate: "2027-03-10",
        actualDate: null,
      }),
    ).toBe("Birth, due 10 Mar 2027");
    expect(
      arrivalText({
        kind: "birth",
        children: 2,
        expectedDate: "2027-03-10",
        actualDate: "2027-03-02",
      }),
    ).toBe("Birth of twins, 2 Mar 2027");
    expect(
      arrivalText({
        kind: "placement",
        children: 3,
        expectedDate: "2027-03-10",
        actualDate: null,
      }),
    ).toBe("Placement of 3 children, expected 10 Mar 2027");
  });

  it("runs its Window from the actual date, else the expected one", () => {
    expect(
      arrivalWindowOf(
        { expectedDate: "2027-03-10", actualDate: null },
        setting(),
      ),
    ).toEqual({ first: "2026-12-23", last: "2028-03-09" });
    expect(
      arrivalWindowOf(
        { expectedDate: "2027-03-10", actualDate: "2027-03-24" },
        setting(),
      ),
    ).toEqual({ first: "2027-01-06", last: "2028-03-23" });
  });

  it("gives an Allowance in the days it counts, the one for two or more where there is one", () => {
    expect(allowanceOf(setting(), 1)).toBe(364);
    expect(allowanceOf(setting({ allowanceForSeveral: 60 }), 2)).toBe(420);
    expect(allowanceOf(setting({ allowanceForSeveral: 60 }), 1)).toBe(364);
    expect(allowanceOf(setting(), 2)).toBe(364);
    expect(allowanceOf(setting({ unit: "days", allowance: 10 }), 1)).toBe(10);
    expect(allowanceOf(setting({ allowance: null }), 1)).toBeNull();
  });
});

describe("days outside an Arrival's Window", () => {
  const window = { first: "2026-12-23", last: "2028-03-09" };

  it("are none inside it, its first and last days included", () => {
    expect(
      outsideWindowOf(
        { firstDay: "2026-12-23", lastDay: "2028-03-09" },
        window,
      ),
    ).toBeUndefined();
  });

  it("are the days before it opens or after it closes", () => {
    expect(
      outsideWindowOf(
        { firstDay: "2026-12-22", lastDay: "2027-01-10" },
        window,
      ),
    ).toEqual({ early: true, late: false });
    expect(
      outsideWindowOf(
        { firstDay: "2028-03-01", lastDay: "2028-03-10" },
        window,
      ),
    ).toEqual({ early: false, late: true });
  });

  it("are only those newly covered when Time off's dates change", () => {
    const was = { firstDay: "2026-12-01", lastDay: "2027-01-10" };
    expect(
      outsideWindowOf(
        { firstDay: "2026-12-01", lastDay: "2027-01-20" },
        window,
        was,
      ),
    ).toBeUndefined();
    expect(
      outsideWindowOf(
        { firstDay: "2026-11-30", lastDay: "2027-01-10" },
        window,
        was,
      ),
    ).toEqual({ early: true, late: false });
  });

  it("are refused in words, with the Window's dates and the day to start or end on", () => {
    expect(
      windowRefusalText("Maternity leave", window, {
        early: true,
        late: false,
      }),
    ).toBe(
      "Maternity leave for this arrival can be taken from 23 Dec 2026 to 9 Mar 2028. Start on 23 Dec 2026 or later.",
    );
    expect(
      windowRefusalText("Maternity leave", window, {
        early: false,
        late: true,
      }),
    ).toBe(
      "Maternity leave for this arrival can be taken from 23 Dec 2026 to 9 Mar 2028. End on 9 Mar 2028 or earlier.",
    );
    expect(
      windowRefusalText("Maternity leave", window, { early: true, late: true }),
    ).toBe(
      "Maternity leave for this arrival can be taken from 23 Dec 2026 to 9 Mar 2028. Change both days.",
    );
  });
});

describe("what leave for an Arrival leaves", () => {
  const window = { first: "2026-12-23", last: "2028-03-09" };

  it("says what's left of the Allowance and the last day to take it", () => {
    expect(
      arrivalLeavesText({
        unit: "weeks",
        allowance: 364,
        counted: 182,
        asking: 12,
        window,
      }),
    ).toBe("Leaves 24 weeks 2 days of 52 weeks, to take by 9 Mar 2028.");
  });

  it("says only the last day where there's no limit but the Window", () => {
    expect(
      arrivalLeavesText({
        unit: "days",
        allowance: null,
        counted: 0,
        asking: 10,
        window,
      }),
    ).toBe("No limit but the Window: take it by 9 Mar 2028.");
  });

  it("says how far over it goes, never refusing", () => {
    expect(
      arrivalLeavesText({
        unit: "days",
        allowance: 10,
        counted: 8,
        asking: 4,
        window,
      }),
    ).toBe(
      "That’s 2 days more than the 10 days for this arrival, to take by 9 Mar 2028.",
    );
  });
});
