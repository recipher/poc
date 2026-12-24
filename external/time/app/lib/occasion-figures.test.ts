import { describe, expect, it } from "vitest";

import {
  freshOccasion,
  occasionCardsIn,
  occasionEntitlementsOf,
  occasionAllowanceOf,
  occasionFiguresOf,
  occasionLeavesOf,
  occasionLineText,
  occasionsBeside,
} from "./occasion-figures.ts";
import type { FixedOccasionSetting, OccasionShown } from "./occasions.ts";
import type { WorkingPattern } from "./working-patterns.ts";

/** A one-week pattern from `from`, `days` days of 7h 30m. */
const pattern = (from: string, days: number): WorkingPattern => ({
  id: `${from} ${days}`,
  from,
  weeks: 1,
  minutes: Array.from({ length: 7 }, (_, day) => (day < days ? 450 : 0)),
});

const setting = (
  given: Partial<FixedOccasionSetting> = {},
): FixedOccasionSetting => ({
  unit: "days",
  proRate: false,
  gives: { allowance: 3 },
  fullTimeWeek: { days: 5, minutes: 2250 },
  ...given,
});

const standing = [
  {
    firstDay: "2027-01-04",
    lastDay: "2027-01-04",
    startsAfternoon: false,
    endsMorning: false,
  },
];

const occasion = (given: Partial<OccasionShown> = {}): OccasionShown => ({
  id: "one",
  typeId: "bereavement",
  date: "2026-11-02",
  setting: setting(),
  adjustments: [],
  taken: 0,
  booked: 0,
  awaiting: 0,
  standing,
  ...given,
});

const worker = { startDate: "2020-01-06", patterns: [] };

/** An Adjustment of `amount`, as the page gets one. */
const adjustment = (amount: number, reason = "A long journey") => ({
  id: `adjustment ${amount}`,
  amount,
  reason,
  madeAt: "2026-11-05T09:00:00.000Z",
  madeBy: { id: "alice", name: "Alice", email: "alice@example.com" },
});

describe("Adjustments", () => {
  it("add to the pro-rated amount, never pro-rated themselves, and what's left", () => {
    expect(
      occasionFiguresOf(
        occasion({
          setting: setting({ proRate: true }),
          adjustments: [adjustment(2), adjustment(-0.5)],
          taken: 1,
        }),
        { ...worker, patterns: [pattern("2026-01-05", 4)] },
      ),
    ).toMatchObject({ entitlement: 4, left: 3 });
  });

  it("count for nothing where there's no fixed amount", () => {
    expect(
      occasionFiguresOf(
        occasion({
          setting: setting({ gives: { allowance: null } }),
          adjustments: [adjustment(2)],
        }),
        worker,
      ),
    ).toMatchObject({ entitlement: null, left: null });
  });

  it("change what asking for more leaves", () => {
    const adjusted = occasion({ adjustments: [adjustment(2)], taken: 3 });
    expect(occasionLeavesOf(adjusted, 1, worker).leaves).toEqual([
      "Leaves 1 day of 5 days.",
    ]);
    expect(occasionLeavesOf(adjusted, 3, worker).warnings).toEqual([
      "1 day more than the 5 days given for this.",
    ]);
    // Taking away more than there was leaves less than nothing.
    expect(
      occasionLeavesOf(occasion({ adjustments: [adjustment(-5)] }), 1, worker)
        .warnings,
    ).toEqual(["3 days more than the −2 days given for this."]);
  });

  it("are told with their reasons on the card's row", () => {
    const [card] = occasionCardsIn(
      [
        occasion({
          setting: setting({ unit: "weeks", gives: { allowance: 2 } }),
          adjustments: [adjustment(9), adjustment(-7, "Added too much")],
        }),
      ],
      { start: "2026-01-01", end: "2026-12-31" },
      worker,
    );
    expect(card!.rows[0]!.adjusted).toEqual([
      "Added 1 week 2 days: “A long journey”.",
      "Took away 1 week: “Added too much”.",
    ]);
  });

  it("are made to each with Standing Time off, by what its setting gave and what's been added", () => {
    const listed = occasionEntitlementsOf(
      [
        occasion({
          setting: setting({ proRate: true }),
          adjustments: [adjustment(2)],
          taken: 1,
        }),
        occasion({ id: "cancelled", standing: [] }),
      ],
      { ...worker, patterns: [pattern("2026-01-05", 4)] },
    );
    expect(listed).toMatchObject([
      {
        occasionId: "one",
        typeId: "bereavement",
        date: "2026-11-02",
        given: 3,
        allowance: 2.5,
        entitlement: 4.5,
        left: 3.5,
        adjustments: [{ amount: 2 }],
      },
    ]);
  });
});

describe("what an Occasion gives", () => {
  const proRated = setting({ proRate: true });
  const on = (date: string, days: number, from = "2026-01-05") =>
    occasionAllowanceOf(
      { date, setting: proRated },
      { startDate: "2020-01-06", patterns: [pattern(from, days)] },
    );

  it("scales up as well as down by the pattern on its date, in half days", () => {
    expect(on("2026-11-02", 4)).toBe(2.5);
    expect(on("2026-11-02", 6)).toBe(4);
  });

  it("goes by hours in hours", () => {
    expect(
      occasionAllowanceOf(
        {
          date: "2026-11-02",
          setting: setting({
            unit: "hours",
            proRate: true,
            gives: { allowance: 1200 },
          }),
        },
        { ...worker, patterns: [pattern("2026-01-05", 6)] },
      ),
    ).toBe(1440);
  });

  it("isn't changed by a pattern starting later, but is by one from its date", () => {
    expect(on("2026-11-02", 4, "2026-11-03")).toBe(3);
    expect(on("2026-11-02", 4, "2026-11-02")).toBe(2.5);
  });

  it("goes by the pattern on the Start date where that's later, whole for a joiner", () => {
    const patterns = [pattern("2026-11-09", 4), pattern("2026-12-07", 2)];
    const given = { date: "2026-11-02", setting: proRated };
    expect(
      occasionAllowanceOf(given, { startDate: "2026-11-09", patterns }),
    ).toBe(2.5);
    expect(
      occasionAllowanceOf(given, { startDate: "2026-11-02", patterns }),
    ).toBe(3);
  });

  it("never scales calendar days, saying what they are", () => {
    const fifteen = occasion({
      setting: setting({
        unit: "calendarDays",
        proRate: true,
        gives: { allowance: 15 },
      }),
      taken: 10,
    });
    const figures = occasionFiguresOf(fifteen, {
      ...worker,
      patterns: [pattern("2026-01-05", 1)],
    });
    expect(occasionLineText(figures)).toBe(
      "10 calendar days taken · 5 calendar days left",
    );
    expect(occasionLeavesOf(fifteen, 7, worker).warnings).toEqual([
      "2 calendar days more than the 15 calendar days given for this.",
    ]);
  });

  it("counts weeks in calendar days, never scaled, nor scales where the setting doesn't pro-rate", () => {
    const by = { ...worker, patterns: [pattern("2026-01-05", 1)] };
    expect(
      occasionAllowanceOf(
        {
          date: "2026-11-02",
          setting: setting({
            unit: "weeks",
            proRate: true,
            gives: { allowance: 2 },
          }),
        },
        by,
      ),
    ).toBe(14);
    expect(occasionAllowanceOf(occasion(), by)).toBe(3);
  });
});

describe("an Occasion's line", () => {
  const line = (given: Partial<OccasionShown>) =>
    occasionLineText(occasionFiguresOf(occasion(given), worker));

  it("says what's taken, booked and awaiting, then what's left", () => {
    expect(line({ taken: 1, booked: 0.5, awaiting: 0.5 })).toBe(
      "1 day taken · 0.5 days booked · 0.5 days awaiting a decision · 1 day left",
    );
    expect(line({ taken: 3 })).toBe("3 days taken · All used");
    expect(line({ booked: 5 })).toBe("5 days booked · 2 days over");
    expect(line({})).toBe("None taken · 3 days left");
    expect(
      line({ taken: 9, setting: setting({ gives: { allowance: null } }) }),
    ).toBe("9 days taken · No fixed amount");
    expect(line({ setting: setting({ gives: { allowance: 0 } }) })).toBe(
      "None taken · 0 days left",
    );
  });
});

describe("what leave asked for leaves", () => {
  const asking = (days: number, given: Partial<OccasionShown> = {}) => {
    const { before, after, leaves, warnings } = occasionLeavesOf(
      occasion(given),
      days,
      worker,
    );
    return { left: [before.left, after.left], leaves, warnings };
  };

  it("says what's left, of what's given", () => {
    expect(asking(1, { taken: 1 })).toEqual({
      left: [2, 1],
      leaves: ["Leaves 1 day of 3 days."],
      warnings: [],
    });
  });

  it("warns of more than is given, using it all", () => {
    expect(asking(2, { booked: 2 })).toEqual({
      left: [1, -1],
      leaves: ["Uses all 3 days."],
      warnings: ["1 day more than the 3 days given for this."],
    });
  });

  it("only warns once there was nothing left to use", () => {
    expect(asking(1, { taken: 3 })).toEqual({
      left: [0, -1],
      leaves: [],
      warnings: ["1 day more than the 3 days given for this."],
    });
  });

  it("has nothing to go over with no fixed amount", () => {
    expect(
      asking(20, { setting: setting({ gives: { allowance: null } }) }),
    ).toEqual({
      left: [null, null],
      leaves: ["No fixed amount, so nothing to go over."],
      warnings: [],
    });
  });

  it("reads the same for something new", () => {
    expect(
      occasionLeavesOf(freshOccasion("2026-11-02", setting()), 2, worker)
        .leaves,
    ).toEqual(["Leaves 1 day of 3 days."]);
  });
});

describe("the cards of a Leave year", () => {
  const bounds = { start: "2026-01-01", end: "2026-12-31" };

  it("has one a Type, a row for each dated in the year with Standing Time off", () => {
    const cards = occasionCardsIn(
      [
        occasion({ id: "before", date: "2025-12-31" }),
        occasion({ id: "first", date: "2026-01-01", taken: 1 }),
        occasion({ id: "other", typeId: "caring" }),
        occasion({ id: "last", date: "2026-12-31", booked: 4 }),
        occasion({ id: "declined", standing: [] }),
        occasion({ id: "after", date: "2027-01-01" }),
      ],
      bounds,
      worker,
    );
    expect(
      cards.map(({ typeId, rows }) => [
        typeId,
        rows.map(({ occasionId, left }) => [occasionId, left]),
      ]),
    ).toEqual([
      [
        "bereavement",
        [
          ["first", 2],
          ["last", -1],
        ],
      ],
      ["caring", [["other", 3]]],
    ]);
  });
});

describe("the others beside an Occasion", () => {
  it("are of its Type with Standing Time off, those with its date apart", () => {
    const one = occasion();
    const { same, others } = occasionsBeside(
      one,
      [
        one,
        occasion({ id: "twin", awaiting: 1 }),
        occasion({ id: "older", date: "2024-03-01", taken: 2 }),
        occasion({ id: "elsewhere", typeId: "caring" }),
        occasion({ id: "declined", standing: [] }),
      ],
      worker,
    );
    expect(same.map(({ occasionId }) => occasionId)).toEqual(["twin"]);
    expect(others.map(({ occasionId }) => occasionId)).toEqual(["older"]);
  });
});
