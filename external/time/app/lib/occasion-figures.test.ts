import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import { describe, expect, it } from "vitest";

import type { Deadline } from "./deadlines.ts";
import { addDays } from "./days.ts";
import {
  deadlineOf,
  deadlineRowText,
  occasionYetToMake,
  occasionCardsIn,
  occasionEntitlementsOf,
  occasionAllowanceOf,
  occasionEditedOf,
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
  gives: { allowance: 3, deadline: null, mostBlocks: null },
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
  version: 1,
  approved: false,
  typeId: "bereavement",
  date: "2026-11-02",
  setting: setting(),
  adjustments: [],
  taken: 0,
  booked: 0,
  awaiting: 0,
  standing,
  counted: [],
  ...given,
});

const worker = {
  startDate: "2020-01-06",
  patterns: [],
  calendar: {
    workingWeek: [...mondayToFriday],
    holidays: {},
    closures: {},
    workedHolidays: {},
    floatingHolidays: {},
  },
  today: "2026-06-15",
};

/** Whole days from `firstDay` to `lastDay`, each counting one. */
const leave = (firstDay: string, lastDay = firstDay) => {
  const days = [];
  for (let date = firstDay; date <= lastDay; date = addDays(date, 1)) {
    days.push({ date, amount: 1, minutes: 480 });
  }
  return {
    span: { firstDay, lastDay, startsAfternoon: false, endsMorning: false },
    days,
  };
};

/** An Adjustment of `amount`, as the page gets one. */
const adjustment = (amount: number, reason = "A long journey") => ({
  id: `adjustment ${amount}`,
  amount,
  reason,
  madeAt: "2026-11-05T09:00:00.000Z",
  madeBy: { id: "alice", name: "Alice", email: "alice@example.com" },
});

describe("what a change does", () => {
  const tenDays = setting({
    gives: {
      allowance: 10,
      deadline: { by: "start", count: 4, unit: "weeks" },
      mostBlocks: null,
    },
  });
  const twoDays = leave("2026-12-15", "2026-12-16");
  const booked = occasion({
    setting: tenDays,
    booked: 2,
    standing: [twoDays.span],
    counted: twoDays.days,
  });

  it("to the date, is the amount as it was, the new Deadline and what's late by it", () => {
    expect(occasionEditedOf(booked, { date: "2026-12-15" }, worker)).toEqual({
      gives: ["Gives 10 days.", "Start it by 11 Jan 2027."],
      warnings: [],
    });
    expect(occasionEditedOf(booked, { date: "2026-11-02" }, worker)).toEqual({
      gives: ["Gives 10 days.", "Start it by 29 Nov 2026."],
      warnings: ["Starts after 29 Nov 2026, the last day to start it."],
    });
  });

  it("to the Case, is the new amount beside the old, its Deadline or that it has none, and what's over", () => {
    const one = setting({
      gives: { allowance: 1, deadline: null, mostBlocks: null },
    });
    expect(
      occasionEditedOf(booked, { date: "2026-12-15", setting: one }, worker),
    ).toEqual({
      gives: ["Gives 1 day, not 10 days.", "No last day to take it by."],
      warnings: ["1 day more than the 1 day given for this."],
    });
    const unlimited = setting({
      gives: { allowance: null, deadline: null, mostBlocks: null },
    });
    expect(
      occasionEditedOf(
        booked,
        { date: "2026-12-15", setting: unlimited },
        worker,
      ).gives[0],
    ).toBe("Gives no fixed amount, not 10 days.");
  });

  it("follows the pattern on the new date, and says the Deadline of one that takes no more", () => {
    const by = {
      ...worker,
      patterns: [pattern("2026-01-05", 5), pattern("2026-12-07", 3)],
    };
    const scaled = occasion({
      setting: { ...tenDays, proRate: true },
      takesNoMore: true,
    });
    expect(occasionEditedOf(scaled, { date: "2026-12-15" }, by).gives).toEqual([
      "Gives 6 days, not 10 days.",
      "Start it by 11 Jan 2027.",
    ]);
  });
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
          setting: setting({
            gives: { allowance: null, deadline: null, mostBlocks: null },
          }),
          adjustments: [adjustment(2)],
        }),
        worker,
      ),
    ).toMatchObject({ entitlement: null, left: null });
  });

  it("change what asking for more leaves", () => {
    const adjusted = occasion({ adjustments: [adjustment(2)], taken: 3 });
    expect(
      occasionLeavesOf(adjusted, leave("2027-01-04"), worker).leaves,
    ).toEqual(["Leaves 1 day of 5 days."]);
    expect(
      occasionLeavesOf(adjusted, leave("2027-01-04", "2027-01-06"), worker)
        .warnings,
    ).toEqual(["1 day more than the 5 days given for this."]);
    // Taking away more than there was leaves less than nothing.
    expect(
      occasionLeavesOf(
        occasion({ adjustments: [adjustment(-5)] }),
        leave("2027-01-04"),
        worker,
      ).warnings,
    ).toEqual(["3 days more than the −2 days given for this."]);
  });

  it("are told with their reasons on the card's row", () => {
    const [card] = occasionCardsIn(
      [
        occasion({
          setting: setting({
            unit: "weeks",
            gives: { allowance: 2, deadline: null, mostBlocks: null },
          }),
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
            gives: { allowance: 1200, deadline: null, mostBlocks: null },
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
        gives: { allowance: 15, deadline: null, mostBlocks: null },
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
    expect(
      occasionLeavesOf(fifteen, leave("2026-11-16", "2026-11-22"), worker)
        .warnings,
    ).toEqual([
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
            gives: { allowance: 2, deadline: null, mostBlocks: null },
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
      line({
        taken: 9,
        setting: setting({
          gives: { allowance: null, deadline: null, mostBlocks: null },
        }),
      }),
    ).toBe("9 days taken · No fixed amount");
    expect(
      line({
        setting: setting({
          gives: { allowance: 0, deadline: null, mostBlocks: null },
        }),
      }),
    ).toBe("None taken · 0 days left");
  });
});

describe("what leave asked for leaves", () => {
  const asking = (days: number, given: Partial<OccasionShown> = {}) => {
    const { before, after, leaves, warnings } = occasionLeavesOf(
      occasion(given),
      leave("2027-01-01", addDays("2026-12-31", days)),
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
      asking(20, {
        setting: setting({
          gives: { allowance: null, deadline: null, mostBlocks: null },
        }),
      }),
    ).toEqual({
      left: [null, null],
      leaves: ["No fixed amount, so nothing to go over."],
      warnings: [],
    });
  });

  it("reads the same for something new", () => {
    expect(
      occasionLeavesOf(
        occasionYetToMake("2026-11-02", setting()),
        leave("2026-11-03", "2026-11-04"),
        worker,
      ).leaves,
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

describe("a Deadline", () => {
  const lastDay = (
    date: string,
    count: number,
    unit: Deadline["unit"],
  ): string | undefined =>
    deadlineOf(
      {
        date,
        setting: setting({
          gives: {
            allowance: 3,
            deadline: { by: "start", count, unit },
            mostBlocks: null,
          },
        }),
      },
      worker.today,
    )?.lastDay;

  it("counts the date as day 1", () => {
    expect(lastDay("2026-12-15", 4, "weeks")).toBe("2027-01-11");
    expect(lastDay("2026-06-01", 12, "months")).toBe("2027-05-31");
    expect(lastDay("2026-06-01", 1, "years")).toBe("2027-05-31");
    expect(lastDay("2026-06-01", 18, "years")).toBe("2044-05-31");
  });

  it("goes by a shorter month's last day, a leap day's among them", () => {
    // The 31st has no match in February, nor 29 February in 2029.
    expect(lastDay("2027-01-31", 1, "months")).toBe("2027-02-27");
    expect(lastDay("2028-01-31", 1, "months")).toBe("2028-02-28");
    expect(lastDay("2028-02-29", 1, "years")).toBe("2029-02-27");
    expect(lastDay("2028-02-29", 4, "years")).toBe("2032-02-28");
    expect(lastDay("2027-03-01", 1, "years")).toBe("2028-02-29");
  });

  /** One dated 15 December 2026, whose Deadline of 4 weeks is 11 January. */
  const due = (
    by: Deadline["by"],
    given: Partial<OccasionShown> = {},
    mostBlocks: number | null = null,
  ) =>
    occasion({
      date: "2026-12-15",
      setting: setting({
        gives: {
          allowance: 10,
          deadline: { by, count: 4, unit: "weeks" },
          mostBlocks,
        },
      }),
      standing: [],
      ...given,
    });
  const warns = (
    one: OccasionShown,
    asked: ReturnType<typeof leave>,
  ): string[] => occasionLeavesOf(one, asked, worker).warnings;

  it("to start by judges each piece by its first day alone", () => {
    expect(warns(due("start"), leave("2027-01-11", "2027-01-15"))).toEqual([]);
    expect(warns(due("start"), leave("2027-01-12"))).toEqual([
      "Starts after 11 Jan 2027, the last day to start it.",
    ]);
  });

  it("to finish by makes every day after it late, in the unit it counts in", () => {
    expect(warns(due("finish"), leave("2027-01-11"))).toEqual([]);
    expect(warns(due("finish"), leave("2027-01-10", "2027-01-13"))).toEqual([
      "2 days after 11 Jan 2027, the last day to take it.",
    ]);
    const inHours = due("finish");
    inHours.setting = {
      ...inHours.setting,
      unit: "hours",
      gives: { ...inHours.setting.gives, allowance: 9600 },
    };
    expect(warns(inHours, leave("2027-01-12"))).toEqual([
      "8h after 11 Jan 2027, the last day to take it.",
    ]);
  });

  it("never flags leave before the date", () => {
    for (const by of ["start", "finish"] as const) {
      expect(warns(due(by), leave("2026-12-01", "2026-12-04"))).toEqual([]);
    }
  });

  it("says only the asked leave is late, not what's already there", () => {
    const late = due("start", {
      standing: [leave("2027-01-20").span],
      counted: leave("2027-01-20").days,
      booked: 1,
    });
    expect(warns(late, leave("2027-01-05"))).toEqual([]);
  });

  it("warns of more Blocks than usual, joined over a weekend", () => {
    // Friday 18 December, then Tuesday 22.
    const two = due(
      "finish",
      { standing: [leave("2026-12-18").span, leave("2026-12-22").span] },
      2,
    );
    expect(warns(two, leave("2026-12-21"))).toEqual([]);
    expect(warns(two, leave("2026-12-28"))).toEqual([
      "Taken in 3 Blocks: usually up to 2.",
    ]);
  });

  it("is given while something is left, which has lapsed once it's passed", () => {
    const says = (
      by: Deadline["by"],
      today: string,
      given: Partial<OccasionShown> = {},
    ) => {
      const figures = occasionFiguresOf(due(by, given), { ...worker, today });
      return [occasionLineText(figures), deadlineRowText(figures)];
    };
    expect(says("start", "2027-01-11")).toEqual([
      "None taken · 10 days left",
      "Start it by 11 Jan 2027",
    ]);
    expect(says("finish", "2027-01-11")).toEqual([
      "None taken · 10 days left",
      "Take it by 11 Jan 2027",
    ]);
    expect(says("start", "2027-01-12", { taken: 4 })).toEqual([
      "4 days taken · 6 days lapsed",
      "Last day to start it was 11 Jan 2027",
    ]);
    expect(says("finish", "2027-01-12", { taken: 4 })).toEqual([
      "4 days taken · 6 days lapsed",
      "Last day to take it was 11 Jan 2027",
    ]);
    // Nothing left to lose.
    expect(says("finish", "2027-01-12", { taken: 10 })).toEqual([
      "10 days taken · All used",
      undefined,
    ]);
    expect(says("finish", "2027-01-12", { taken: 11 })).toEqual([
      "11 days taken · 1 day over",
      undefined,
    ]);
  });

  it("puts what's late and more Blocks than usual on the card's row", () => {
    const [card] = occasionCardsIn(
      [
        due(
          "finish",
          {
            standing: [leave("2026-12-18").span, leave("2027-01-13").span],
            counted: [
              leave("2026-12-18").days,
              leave("2027-01-13").days,
            ].flat(),
            booked: 2,
          },
          1,
        ),
      ],
      { start: "2026-01-01", end: "2026-12-31" },
      worker,
    );
    expect(card!.rows[0]!.warnings).toEqual([
      "1 day after 11 Jan 2027, the last day to take it.",
      "Taken in 2 Blocks: usually up to 1.",
    ]);
  });
});
