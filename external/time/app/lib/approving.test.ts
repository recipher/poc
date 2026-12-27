import { describe, expect, it } from "vitest";

import { approvingForArrival, approvingOf } from "./approving";

const nothing = { brokenLimits: [], outside: [], carriedUsed: [] };
const year = (year: number) => ({
  year,
  bounds: { start: `${year}-01-01`, end: `${year}-12-31` },
});

describe("approving a request that counts per Leave year", () => {
  it("agrees to everything there is to flag, days taken early first", () => {
    expect(
      approvingOf({
        typeName: "Annual leave",
        leaves: [
          {
            ...year(2026),
            days: 5,
            left: -2,
            more: 2,
            beforeEarned: { on: "2026-07-17", more: 4 },
          },
        ],
        brokenLimits: ["A Limit"],
        outside: ["Outside"],
        carriedUsed: ["Uses 2 days carried over."],
      }),
    ).toEqual({
      agrees: [
        {
          line: "That’s 4 days more Annual leave than will have been earned by 17 Jul.",
          means: "approving it is the agreement to take it early",
        },
        { line: "That’s 2 days more Annual leave than is left." },
        { line: "A Limit" },
        { line: "Outside" },
      ],
      left: ["Left: 3 days → 2 days over"],
      notes: ["Uses 2 days carried over."],
    });
  });

  it("says days not yet earned and not left either once, by the Leave year", () => {
    const early = {
      ...year(2026),
      days: 3,
      left: -3,
      more: 3,
      beforeEarned: { on: "2026-12-31", more: 3 },
    };
    const agreesTo = (leaves: Parameters<typeof approvingOf>[0]["leaves"]) =>
      approvingOf({ ...nothing, typeName: "Annual leave", leaves }).agrees.map(
        ({ line }) => line,
      );
    const notEarned =
      "That’s 3 days more Annual leave than will have been earned by 31 Dec.";
    expect(agreesTo([early])).toEqual([notEarned]);
    // As many in another Leave year are other days.
    expect(
      agreesTo([early, { ...year(2027), days: 3, left: -3, more: 3 }]),
    ).toEqual([
      notEarned,
      "That’s 3 days more Annual leave than is left in the Leave year to 31 Dec 2027.",
    ]);
  });

  it("gives what's left in each Leave year it crosses", () => {
    expect(
      approvingOf({
        ...nothing,
        typeName: "Annual leave",
        leaves: [
          { ...year(2026), days: 2, left: 0, more: 0 },
          { ...year(2027), days: 1, left: 24, more: 0 },
        ],
      }),
    ).toEqual({
      agrees: [],
      left: [
        "Left in the Leave year to 31 Dec 2026: 2 days → 0 days",
        "Left in the Leave year to 31 Dec 2027: 25 days → 24 days",
      ],
      notes: [],
    });
  });
});

describe("approving a request in a Leave year with something to come", () => {
  const approving = (leaves: Parameters<typeof approvingOf>[0]["leaves"]) =>
    approvingOf({
      ...nothing,
      typeName: "Annual leave",
      leaves,
      carriedUsed: ["Uses 2 days carried over."],
    });
  const noneYet = { from: "2028-04-01", days: 10 };

  it("says there's none yet, and from when there is, once for years that wait alike", () => {
    expect(
      approving([
        { ...year(2026), days: 2, left: -2, more: 2, noneYet },
        // Another request is over already.
        { ...year(2027), days: 1, left: -4, more: 1, noneYet },
      ]),
    ).toEqual({
      agrees: [
        {
          line: "That’s 2 days more Annual leave than is left in the Leave year to 31 Dec 2026.",
        },
        {
          line: "That’s 1 day more Annual leave than is left in the Leave year to 31 Dec 2027.",
        },
      ],
      left: [
        "Left in the Leave year to 31 Dec 2026: None yet → 2 days over",
        "Left in the Leave year to 31 Dec 2027: 3 days over → 4 days over",
      ],
      notes: [
        "No Annual leave until 1 Apr 2028, when 10 days are theirs.",
        "Uses 2 days carried over.",
      ],
    });
  });

  it("says the Step still to come the Allowance rests on, naming the Leave year", () => {
    const stepToCome = {
      months: 60,
      allowance: 30,
      reachedOn: "2027-07-01",
      proRated: false,
    };
    expect(
      approving([{ ...year(2027), days: 2, left: 28, more: 0, stepToCome }]),
    ).toEqual({
      agrees: [],
      left: ["Left: 30 days → 28 days"],
      notes: [
        "The Leave year to 31 Dec 2027 has 30 days throughout, for the 5 years’ service reached on 1 Jul 2027.",
        "Uses 2 days carried over.",
      ],
    });
  });
});

describe("approving a request for an Arrival", () => {
  it("with no limit has nothing left to give, only its last day", () => {
    expect(
      approvingForArrival({
        typeName: "Parental leave",
        unit: "days",
        allowance: null,
        mostBlocks: null,
        counted: 3,
        asking: 2,
        blocks: 1,
        window: { first: "2026-09-07", last: "2026-11-01" },
        outside: ["Outside"],
      }),
    ).toEqual({
      agrees: [{ line: "Outside" }],
      left: [],
      notes: ["No limit but the Window: take it by 1 Nov 2026."],
    });
  });
});
