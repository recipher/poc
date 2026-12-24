import { describe, expect, it } from "vitest";

import { occasionLessThan, occasionProRateExample } from "./occasions.ts";

describe("where a per-Occasion setting gives less than the layer above", () => {
  it("says both amounts, or that the layer above sets no fixed one", () => {
    expect(
      occasionLessThan({ allowance: 3 }, { allowance: 5 }, "days"),
    ).toEqual(["3 days, not 5 days"]);
    expect(
      occasionLessThan({ allowance: 600 }, { allowance: 960 }, "hours"),
    ).toEqual(["10h, not 16h"]);
    expect(
      occasionLessThan({ allowance: 2 }, { allowance: null }, "weeks"),
    ).toEqual(["2 weeks, where it sets no fixed amount"]);
  });

  it("says nothing of as much, more, or no fixed amount", () => {
    for (const allowance of [5, 6, null]) {
      expect(occasionLessThan({ allowance }, { allowance: 5 }, "days")).toEqual(
        [],
      );
    }
    expect(
      occasionLessThan({ allowance: null }, { allowance: null }, "days"),
    ).toEqual([]);
  });
});

describe("a per-Occasion pro-rating example", () => {
  const setting = {
    proRate: true,
    fullTimeWeek: { days: 5, minutes: 2250 },
    standardDay: 480,
  };

  it("scales up as well as down, to half days", () => {
    // 4/5 of 3 is 2.4, rounded up to 2.5; 6/5 of 3 is 3.6, up to 4.
    expect(
      occasionProRateExample({ ...setting, unit: "days", allowance: 3 }),
    ).toBe(
      "By their pattern on the Occasion’s date, against the Full-time week (5 days, 37h 30m). Of 3 days, a Worker on 4 days gets 2.5 days, and one on 6 days 4 days. Per Leave year, nobody gets more than the Allowance.",
    );
  });

  it("goes by the hours of a week in hours, and a Working week × Standard day where no Full-time week is set", () => {
    expect(
      occasionProRateExample({
        ...setting,
        fullTimeWeek: null,
        unit: "hours",
        allowance: 24 * 60,
      }),
    ).toBe(
      "By their pattern on the Occasion’s date, against the Full-time week (Working week × 8h). Of 24h, a Worker on 4 days (32h) gets 19h 12m, and one on 6 days (48h) 28h 48m, where the Working week is Monday to Friday. Per Leave year, nobody gets more than the Allowance.",
    );
  });

  it("says everyone gets the whole Allowance where it's off", () => {
    expect(
      occasionProRateExample({
        ...setting,
        proRate: false,
        unit: "days",
        allowance: 3,
      }),
    ).toBe(
      "Every Worker gets the whole Allowance, whatever their Working pattern.",
    );
  });
});
