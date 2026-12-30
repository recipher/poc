// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  allowanceOf,
  arrivalCardsIn,
  arrivalEntitlementsOf,
  arrivalLeavesOf,
  type ArrivalFacts,
  arrivalEditProblem,
  type ArrivalShown,
  mayEditArrival,
  type FixedType,
  arrivalText,
  arrivalWindowOf,
  fixedWindowOf,
  arrivalLessThan,
  outsideArrivalWindowNotes,
  holidaysInside,
  outsideWindowOf,
  windowsText,
  windowExampleText,
  windowOf,
  windowRefusalText,
} from "./arrivals.ts";
import type { ArrivalSetting, WindowSetting } from "./policies.ts";
import type { WorkingCalendar } from "./working-days.ts";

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

  it("says the Allowances can't be compared where the Day counts differ, and the rest", () => {
    const every: ArrivalSetting = { ...country, unit: "calendarDays" };
    const without = (restDay: 5 | 7): ArrivalSetting => ({
      ...every,
      dayCount: { days: "exceptHolidaysAndRestDay", restDay },
    });

    expect(
      arrivalLessThan({ ...without(7), allowance: 40, mostBlocks: 1 }, every),
    ).toEqual([
      "counts every day except Holidays and Sundays, not every day, so the Allowances can’t be compared",
      "up to 1 Block, not up to 2 Blocks",
    ]);
    expect(arrivalLessThan(without(5), without(7))).toEqual([
      "counts every day except Holidays and Fridays, not every day except Holidays and Sundays, so the Allowances can’t be compared",
    ]);
    expect(
      arrivalLessThan({ ...without(7), allowance: 40 }, without(7)),
    ).toEqual(["40 calendar days, not 52 calendar days"]);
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

  describe("its Window", () => {
    const due = "2027-03-10";
    const windowBorn = (actualDate: string | null, window = setting().window) =>
      arrivalWindowOf({ expectedDate: due, actualDate }, { window });

    it("runs from the expected date until there's an actual one", () => {
      expect(windowBorn(null)).toEqual({
        first: "2026-12-23",
        last: "2028-03-09",
      });
    });

    it("opens from the expected date when the child comes late, and closes from the actual one", () => {
      expect(windowBorn("2027-03-24")).toEqual({
        first: "2026-12-23",
        last: "2028-03-23",
      });
    });

    it("runs from the actual date when the child comes early or on time", () => {
      expect(windowBorn("2027-02-24")).toEqual({
        first: "2026-12-09",
        last: "2028-02-23",
      });
      expect(windowBorn(due)).toEqual(windowBorn(null));
    });

    it("never opens before the child comes when it opens on the date itself", () => {
      const window = closes(8, "weeks");
      expect(windowBorn("2027-03-24", window)).toEqual({
        first: "2027-03-24",
        last: "2027-05-18",
      });
      expect(windowBorn("2027-02-24", window).first).toBe("2027-02-24");
    });

    it("goes by the same dates for a Placement, with an Adjustment moving only its close", () => {
      const placed: ArrivalFacts = {
        kind: "placement",
        children: 1,
        expectedDate: due,
        actualDate: "2027-03-24",
      };
      expect(
        fixedWindowOf(placed, {
          setting: setting(),
          adjustments: [
            {
              id: "j1",
              amount: null,
              extension: 14,
              reason: "Placed late",
              madeAt: "2027-04-01T10:00:00.000Z",
              madeBy: { name: "Alice" },
            },
          ],
        }),
      ).toEqual({ first: "2026-12-23", last: "2028-04-06" });
    });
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
      "Maternity leave for this Arrival can be taken from 23 Dec 2026 to 9 Mar 2028. Start on 23 Dec 2026 or later.",
    );
    expect(
      windowRefusalText("Maternity leave", window, {
        early: false,
        late: true,
      }),
    ).toBe(
      "Maternity leave for this Arrival can be taken from 23 Dec 2026 to 9 Mar 2028. End on 9 Mar 2028 or earlier.",
    );
    expect(
      windowRefusalText("Maternity leave", window, { early: true, late: true }),
    ).toBe(
      "Maternity leave for this Arrival can be taken from 23 Dec 2026 to 9 Mar 2028. Change both days.",
    );
  });
});

describe("what leave for an Arrival leaves", () => {
  const window = { first: "2026-12-23", last: "2028-03-09" };
  const asked = {
    typeName: "Maternity leave",
    unit: "weeks" as const,
    allowance: 364,
    mostBlocks: null,
    counted: 182,
    asking: 12,
    blocks: 1,
    window,
  };

  it("says what's left of the Allowance and the last day to take it", () => {
    expect(arrivalLeavesOf(asked)).toEqual({
      leaves: ["Leaves 24 weeks 2 days of 52 weeks, to take by 9 Mar 2028."],
      warnings: [],
    });
  });

  it("says only the last day where there's no limit but the Window", () => {
    expect(
      arrivalLeavesOf({ ...asked, unit: "days", allowance: null }),
    ).toEqual({
      leaves: ["No limit but the Window: take it by 9 Mar 2028."],
      warnings: [],
    });
  });

  it("warns how far over it goes, never refusing", () => {
    expect(arrivalLeavesOf({ ...asked, counted: 350, asking: 70 })).toEqual({
      leaves: [],
      warnings: [
        "That’s 8 weeks more than the 52 weeks for this Arrival, to take by 9 Mar 2028.",
      ],
    });
    expect(
      arrivalLeavesOf({
        ...asked,
        unit: "days",
        allowance: 10,
        counted: 8,
        asking: 4,
      }).warnings,
    ).toEqual([
      "That’s 2 days more than the 10 days for this Arrival, to take by 9 Mar 2028.",
    ]);
  });

  it("warns of a Block past the most, never refusing", () => {
    expect(
      arrivalLeavesOf({ ...asked, mostBlocks: 1, blocks: 1 }).warnings,
    ).toEqual([]);
    expect(
      arrivalLeavesOf({ ...asked, mostBlocks: 1, blocks: 2 }).warnings,
    ).toEqual([
      "That makes 2 Blocks of Maternity leave, and the Policy expects one.",
    ]);
    expect(
      arrivalLeavesOf({ ...asked, mostBlocks: 2, blocks: 3 }).warnings,
    ).toEqual([
      "That makes 3 Blocks of Maternity leave, and the Policy expects at most 2.",
    ]);
  });
});

const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2027-03-26": "Good Friday", "2027-03-29": "Easter Monday" },
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};
const piece = (firstDay: string, lastDay: string, endsMorning = false) => ({
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning,
});

describe("an Arrival's cards in a Leave year", () => {
  const year2027 = { start: "2027-01-01", end: "2027-12-31" };
  const maternity = (over: Partial<FixedType> = {}): FixedType => ({
    typeId: "maternity",
    setting: setting(),
    counted: 0,
    taken: 0,
    booked: 0,
    awaiting: 0,
    standing: [],
    adjustments: [],
    ...over,
  });
  const arrival = (
    types: FixedType[],
    over: Partial<ArrivalShown> = {},
  ): ArrivalShown => ({
    id: "a1",
    kind: "birth",
    children: 1,
    expectedDate: "2027-03-10",
    actualDate: null,
    shown: true,
    types,
    ...over,
  });
  // Approved from 15 Feb to 15 Aug 2027, 182 days, 30 of them gone by
  // 17 Mar; 14 more asked for.
  const booked = maternity({
    counted: 196,
    taken: 30,
    booked: 152,
    awaiting: 14,
    standing: [
      piece("2027-02-15", "2027-08-15"),
      piece("2027-08-16", "2027-08-29"),
    ],
  });

  it("is one for each Type with Standing Time off, saying what's left and the last day to take it", () => {
    const cards = arrivalCardsIn(
      [arrival([booked, maternity({ typeId: "paternity" })])],
      year2027,
      calendar,
      "2027-03-17",
    );

    expect(cards).toEqual([
      {
        arrivalId: "a1",
        first: true,
        typeId: "maternity",
        arrival: "Birth, due 10 Mar 2027",
        unit: "weeks",
        allowance: 364,
        taken: 30,
        booked: 152,
        awaiting: 14,
        left: 168,
        window: { first: "2026-12-23", last: "2028-03-09" },
        ended: false,
        figure: "24 weeks left",
        of: "of 52 weeks",
        when: "Birth, due 10 Mar 2027 · take it by 9 Mar 2028",
        split:
          "4 weeks 2 days taken · 21 weeks 5 days booked · 2 weeks awaiting a decision",
        warning: undefined,
        adjusted: [],
      },
    ]);
  });

  it("marks each Arrival's first card, which offers its date", () => {
    const cards = arrivalCardsIn(
      [
        arrival([booked, { ...booked, typeId: "paternity" }]),
        arrival([booked], { id: "a2" }),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );
    expect(
      cards.map(({ arrivalId, typeId, first }) => [arrivalId, typeId, first]),
    ).toEqual([
      ["a1", "maternity", true],
      ["a1", "paternity", false],
      ["a2", "maternity", true],
    ]);
  });

  it("is none for an Arrival with no Standing Time off", () => {
    expect(
      arrivalCardsIn(
        [arrival([maternity()], { shown: false })],
        year2027,
        calendar,
        "2027-03-17",
      ),
    ).toEqual([]);
  });

  it("gives the Allowance for two or more children, and says a deficit", () => {
    const [card] = arrivalCardsIn(
      [
        arrival(
          [
            maternity({
              ...booked,
              setting: setting({ allowanceForSeveral: 13 }),
              taken: 30,
              booked: 70,
              awaiting: 0,
            }),
          ],
          { children: 2 },
        ),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );
    expect(card).toMatchObject({
      allowance: 91,
      left: -9,
      figure: "1 week 2 days over",
      of: undefined,
    });
  });

  it("says there's no limit but the Window in place of a figure", () => {
    const [card] = arrivalCardsIn(
      [
        arrival([
          maternity({ ...booked, setting: setting({ allowance: null }) }),
        ]),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );
    expect(card).toMatchObject({
      allowance: null,
      left: null,
      figure: "No limit but the Window",
      of: undefined,
    });
  });

  it("warns of Blocks past the most", () => {
    const [card] = arrivalCardsIn(
      [
        arrival([
          maternity({
            ...booked,
            standing: [
              piece("2027-02-15", "2027-03-01"),
              piece("2027-04-05", "2027-04-18"),
            ],
          }),
        ]),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );
    expect(card?.warning).toBe("In 2 Blocks: the Policy expects one.");
  });

  it("counts a Half day left working as breaking its Blocks", () => {
    const [card] = arrivalCardsIn(
      [
        arrival([
          maternity({
            ...booked,
            setting: setting({ unit: "days" }),
            standing: [
              piece("2027-03-01", "2027-03-05", true),
              piece("2027-03-08", "2027-03-12"),
            ],
          }),
        ]),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );
    expect(card?.warning).toBe("In 2 Blocks: the Policy expects one.");
  });

  it("calls what's left a Lapse once the Window has ended, shown only in the Leave years its Time off touches", () => {
    const ended = arrival([
      maternity({ counted: 196, taken: 196, standing: booked.standing }),
    ]);
    const after = "2028-04-01";

    expect(
      arrivalCardsIn(
        [ended],
        { start: "2028-01-01", end: "2028-12-31" },
        calendar,
        after,
      ),
    ).toEqual([]);
    expect(arrivalCardsIn([ended], year2027, calendar, after)).toEqual([
      expect.objectContaining({
        ended: true,
        left: 168,
        figure: "24 weeks lapsed",
        of: "of 52 weeks",
        when: "Birth, due 10 Mar 2027 · ended 9 Mar 2028",
      }),
    ]);
    // Still open, it's shown in any Leave year.
    expect(
      arrivalCardsIn(
        [ended],
        { start: "2028-01-01", end: "2028-12-31" },
        calendar,
        "2028-03-09",
      ),
    ).toHaveLength(1);
  });
  const adjustment = (
    over: Partial<FixedType["adjustments"][number]>,
  ): FixedType["adjustments"][number] => ({
    id: "j1",
    amount: null,
    extension: null,
    reason: "Born at 30 weeks",
    madeAt: "2027-03-20T10:00:00.000Z",
    madeBy: { name: "Alice" },
    ...over,
  });

  it("adds its Adjustments to the Allowance and the Window's close, saying each with its reason", () => {
    const [card] = arrivalCardsIn(
      [
        arrival([
          maternity({
            ...booked,
            adjustments: [
              adjustment({
                id: "j1",
                amount: 8,
                reason: "8 Holidays fall inside this leave",
              }),
              adjustment({ id: "j2", extension: 42 }),
              adjustment({
                id: "j3",
                amount: -2,
                extension: -7,
                reason: "Two days were given twice",
              }),
            ],
          }),
        ]),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );

    expect(card).toMatchObject({
      allowance: 370,
      left: 174,
      figure: "24 weeks 6 days left",
      of: "of 52 weeks 6 days",
      // 9 March 2028, five weeks later.
      window: { first: "2026-12-23", last: "2028-04-13" },
      when: "Birth, due 10 Mar 2027 · take it by 13 Apr 2028",
      adjusted: [
        "Added 1 week 1 day: “8 Holidays fall inside this leave”.",
        "Extended by 6 weeks: “Born at 30 weeks”.",
        "Took away 2 days and shortened by 1 week: “Two days were given twice”.",
      ],
    });
  });

  it("never closes the Window before the Policy had it", () => {
    const [card] = arrivalCardsIn(
      [
        arrival([
          maternity({
            ...booked,
            adjustments: [
              adjustment({ id: "j1", extension: 14 }),
              adjustment({ id: "j2", extension: -21 }),
            ],
          }),
        ]),
      ],
      year2027,
      calendar,
      "2027-03-17",
    );
    expect(card?.window.last).toBe("2028-03-09");
  });

  it("brings an ended Arrival back into the Leave year today falls in once an extension reopens its Window, its Lapse left again", () => {
    const ended = arrival([
      maternity({
        counted: 196,
        taken: 196,
        standing: booked.standing,
        adjustments: [adjustment({ extension: 42 })],
      }),
    ]);

    expect(
      arrivalCardsIn(
        [ended],
        { start: "2028-01-01", end: "2028-12-31" },
        calendar,
        "2028-04-01",
      ),
    ).toEqual([
      expect.objectContaining({
        ended: false,
        left: 168,
        figure: "24 weeks left",
        when: "Birth, due 10 Mar 2027 · take it by 20 Apr 2028",
      }),
    ]);
  });
});

describe("a Worker's Arrivals in Entitlements", () => {
  const fixed = (over: Partial<FixedType> = {}): FixedType => ({
    typeId: "maternity",
    setting: setting(),
    counted: 14,
    taken: 14,
    booked: 0,
    awaiting: 0,
    standing: [piece("2027-03-22", "2027-04-04")],
    adjustments: [],
    ...over,
  });
  const arrival = (
    id: string,
    types: FixedType[],
    over: Partial<ArrivalShown> = {},
  ): ArrivalShown => ({
    id,
    kind: "birth",
    children: 1,
    expectedDate: "2027-03-10",
    actualDate: null,
    shown: true,
    types,
    ...over,
  });

  it("lists each Type an Arrival still shown fixed, ended or not, with the Policy's close, the extension and the Holidays inside its leave", () => {
    const listed = arrivalEntitlementsOf(
      [
        arrival("a1", [
          fixed({ adjustments: [] }),
          // Fixed, but all its Time off Declined.
          fixed({ typeId: "paternity", counted: 0, taken: 0, standing: [] }),
        ]),
        arrival("a2", [fixed()], { shown: false }),
        arrival("a3", [fixed()], { expectedDate: "2024-01-10" }),
      ],
      calendar,
      "2027-04-10",
    );

    expect(
      listed.map(({ arrivalId, typeId, ended }) => ({
        arrivalId,
        typeId,
        ended,
      })),
    ).toEqual([
      { arrivalId: "a1", typeId: "maternity", ended: false },
      { arrivalId: "a1", typeId: "paternity", ended: false },
      { arrivalId: "a3", typeId: "maternity", ended: true },
    ]);
    expect(listed[0]).toMatchObject({
      given: 364,
      allowance: 364,
      policyLast: "2028-03-09",
      extension: 0,
      // Good Friday and Easter Monday.
      holidays: 2,
      figure: "50 weeks left",
    });
  });

  it("counts Holidays to give back only where every calendar day counts", () => {
    const inCalendarDays = (dayCount?: ArrivalSetting["dayCount"]) =>
      arrivalEntitlementsOf(
        [
          arrival("a1", [
            fixed({
              setting: setting({
                unit: "calendarDays",
                ...(dayCount && { dayCount }),
              }),
            }),
          ]),
        ],
        calendar,
        "2027-04-10",
      )[0]!.holidays;

    expect(inCalendarDays()).toBe(2);
    expect(inCalendarDays({ days: "exceptHolidays" })).toBe(0);
  });
});

describe("Holidays inside leave for an Arrival", () => {
  it("counts the Holidays on Working days its pieces cover, not those on a weekend or a Holiday that floats", () => {
    expect(
      holidaysInside(
        [piece("2027-03-01", "2027-03-27"), piece("2027-03-29", "2027-04-04")],
        {
          ...calendar,
          holidays: {
            ...calendar.holidays,
            // A Saturday, and a day no piece covers.
            "2027-03-06": "Weekend holiday",
            "2027-03-28": "Easter Sunday",
          },
          floatingHolidays: { "2027-03-03": "Floating day" },
        },
      ),
    ).toBe(2);
  });
});

describe("editing an Arrival", () => {
  const facts: ArrivalFacts = {
    kind: "birth",
    children: 1,
    expectedDate: "2027-03-10",
    actualDate: null,
  };
  const today = "2027-03-17";

  it("is the Worker's or an Approver's until the actual date is in, then an Approver's alone, and nobody's while the Worker is Archived", () => {
    const born = { ...facts, actualDate: "2027-03-02" };
    expect(mayEditArrival(facts, "worker", false)).toBe(true);
    expect(mayEditArrival(facts, "approver", false)).toBe(true);
    expect(mayEditArrival(born, "worker", false)).toBe(false);
    expect(mayEditArrival(born, "approver", false)).toBe(true);
    expect(mayEditArrival(facts, "worker", true)).toBe(false);
    expect(mayEditArrival(born, "approver", true)).toBe(false);
    expect(mayEditArrival(facts, undefined, false)).toBe(false);
  });

  it("lets the Worker put the actual date in, never after, and an Approver take it away", () => {
    const born = { ...facts, actualDate: "2027-03-02" };
    expect(arrivalEditProblem(facts, born, "worker", today)).toBeUndefined();
    expect(arrivalEditProblem(born, facts, "worker", today)).toBe("notAllowed");
    expect(
      arrivalEditProblem(born, { ...born, children: 2 }, "worker", today),
    ).toBe("notAllowed");
    expect(arrivalEditProblem(born, facts, "approver", today)).toBeUndefined();
  });

  it("refuses an actual date in the future, and says when nothing changes", () => {
    expect(
      arrivalEditProblem(
        facts,
        { ...facts, actualDate: "2027-03-18" },
        "approver",
        today,
      ),
    ).toBe("actualInFuture");
    expect(
      arrivalEditProblem(
        facts,
        { ...facts, actualDate: today },
        "worker",
        today,
      ),
    ).toBeUndefined();
    expect(arrivalEditProblem(facts, { ...facts }, "worker", today)).toBe(
      "unchanged",
    );
  });
});

describe("an Arrival's Time off outside its Window", () => {
  const born: ArrivalShown = {
    id: "a1",
    kind: "birth",
    children: 1,
    // Due 10 March when the leave was booked, then put right to 31 March:
    // the Window opens on 13 Jan 2027, 11 weeks before.
    expectedDate: "2027-03-31",
    actualDate: "2027-03-31",
    shown: true,
    types: [
      {
        typeId: "maternity",
        setting: setting(),
        counted: 0,
        taken: 0,
        booked: 0,
        awaiting: 0,
        adjustments: [],
        // Monday 4 to Sunday 17 January: 9 days before it opens.
        standing: [piece("2027-01-04", "2027-01-17")],
      },
      {
        typeId: "paternity",
        setting: setting({
          unit: "days",
          window: closes(8, "weeks"),
        }),
        counted: 0,
        taken: 0,
        booked: 0,
        awaiting: 0,
        adjustments: [],
        // Monday 24 May to Friday 4 June: from 26 May, 8 Working days
        // after it ends on 25 May.
        standing: [piece("2027-05-24", "2027-06-04")],
      },
    ],
  };
  const names = (id: string) =>
    id === "maternity" ? "Maternity leave" : "Paternity leave";

  it("is said in words, counted in its unit, as staying and counting", () => {
    expect(outsideArrivalWindowNotes(born, names, calendar)).toEqual([
      "1 week 2 days of Maternity leave are before 13 Jan 2027, when it may start. They stay and keep counting unless someone changes their dates.",
      "8 days of Paternity leave are after 25 May 2027, when it must end. They stay and keep counting unless someone changes their dates.",
    ]);
  });

  it("counts only the days its Day count does, in calendar days", () => {
    const [maternity] = born.types;
    // Monday 4 to Tuesday 12 January fall outside, one of them a Sunday.
    expect(
      outsideArrivalWindowNotes(
        {
          ...born,
          types: [
            {
              ...maternity!,
              setting: setting({
                unit: "calendarDays",
                dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
              }),
            },
          ],
        },
        names,
        calendar,
      ),
    ).toEqual([
      "8 calendar days of Maternity leave are before 13 Jan 2027, when it may start. They stay and keep counting unless someone changes their dates.",
    ]);
  });

  it("names the Arrival on the page", () => {
    expect(
      outsideArrivalWindowNotes(
        { ...born, types: [born.types[0]!] },
        names,
        calendar,
        { named: true },
      ),
    ).toEqual([
      "Birth, 31 Mar 2027: 1 week 2 days of Maternity leave are before 13 Jan 2027, when it may start. They stay and keep counting unless someone changes their dates.",
    ]);
  });

  it("is nothing when it all falls inside", () => {
    expect(
      outsideArrivalWindowNotes(
        {
          ...born,
          expectedDate: "2027-03-10",
          actualDate: null,
          types: [born.types[0]!],
        },
        names,
        calendar,
      ),
    ).toEqual([]);
  });

  it("is nothing for leave from the first day it could start, once the child comes 2 weeks late", () => {
    const late: ArrivalShown = {
      ...born,
      expectedDate: "2027-03-10",
      actualDate: "2027-03-24",
      types: [
        { ...born.types[0]!, standing: [piece("2026-12-23", "2027-12-21")] },
      ],
    };
    expect(outsideArrivalWindowNotes(late, names, calendar)).toEqual([]);
    expect(windowsText(late, names)).toEqual([
      "Maternity leave may then be taken from 23 Dec 2026 to 23 Mar 2028.",
    ]);
  });

  it("moves a Window its Adjustments extended by their extension too", () => {
    const extended = {
      ...born,
      types: [
        {
          ...born.types[1]!,
          adjustments: [
            {
              id: "j1",
              amount: null,
              extension: 14,
              reason: "Born early",
              madeAt: "2027-04-01T10:00:00.000Z",
              madeBy: { name: "Alice" },
            },
          ],
        },
      ],
    };
    expect(windowsText(extended, names)).toEqual([
      "Paternity leave may then be taken from 31 Mar 2027 to 8 Jun 2027.",
    ]);
    expect(outsideArrivalWindowNotes(extended, names, calendar)).toEqual([]);
  });

  it("says what each Type's Window becomes", () => {
    expect(windowsText(born, names)).toEqual([
      "Maternity leave may then be taken from 13 Jan 2027 to 30 Mar 2028.",
      "Paternity leave may then be taken from 31 Mar 2027 to 25 May 2027.",
    ]);
  });
});
