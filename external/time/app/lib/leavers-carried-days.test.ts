// @vitest-environment node
import { describe, expect, it } from "vitest";

import { balanceOf, carriedFrom2027, leave } from "../test/taken-next-year.ts";
import { balanceRowsOf } from "./balance-rows.ts";
import { yearEndText } from "./balance-text.ts";
import {
  carryOverEntryText,
  carryOverFixesOf,
  carryOverStatusOf,
} from "./carry-overs-explained.ts";
import type { CarryOver, CarryOverPart } from "./carry-overs.ts";
import { madeUpText } from "./entitlement-text.ts";
import { carriedUsedText, leavesText } from "./leaves-text.ts";
import { leavesOf } from "./leaves.ts";
import type { CarryOverRule } from "./policies.ts";
import { employedTo } from "../test/employed-to.ts";
import { readIn } from "../test/said.ts";

// Days carried that a Worker still has on their Leaving date never lapse, nor
// are said to (ADR 0073).

const rule: CarryOverRule = {
  tiers: [{ cap: 10, expiryMonths: 4 }],
  deficitCarries: false,
  protectedBy: [],
};
/** Upfront: 20 a year, as it's earned, with days carried to 30 April. */
const upfront = {
  accrual: undefined,
  canBeTaken: undefined,
  proRate: false,
  carryOver: rule,
};
const part = (useBy: string, given: Partial<CarryOverPart>): CarryOverPart => ({
  protectorTypeId: null,
  protectorName: null,
  passing: false,
  expiryMonths: null,
  useBy,
  days: 3,
  remindedAt: null,
  ...given,
});
/** 5 days carried to 30 April 2028, beside `parts`. */
const carried = (given: Partial<CarryOver> = {}): CarryOver => {
  const carryOver: CarryOver = { ...carriedFrom2027(5), rule, ...given };
  delete carryOver.takenNextYear;
  return carryOver;
};
const secondTier = part("2028-05-31", { tier: 2 });
const passing = part("2028-05-31", {
  passing: true,
  carriedFrom: "2026-01-01",
});
const protectedDays = part("2028-05-31", {
  protectorTypeId: "sick",
  protectorName: "Sickness",
  covered: 3,
});

type Given = Partial<Parameters<typeof balanceOf>[0]>;
const balance = (on: string, given: Given = {}) =>
  balanceOf({
    on,
    in: "2028-01-01",
    counting: upfront,
    carryOvers: [carried()],
    ...given,
  });
const leftOn = (on: string, given?: Given) => balance(on, given).left;

describe("What a leaver had left on their Leaving date", () => {
  it.each([
    ["the Leaving date itself", "2028-04-30", 0],
    ["the day before it", "2028-05-01", 5],
  ])("keeps or lapses days to use by %s", (_, leavingDate, lapsed) => {
    const given = { leavingDate };
    const before = leftOn("2028-04-30", given);
    expect(leftOn("2028-05-01", given)).toBe(before - lapsed);
    expect(leftOn("2029-02-01", given)).toBe(before - lapsed);
  });

  it.each([
    ["a second Tier's days", secondTier],
    ["days passing through", passing],
    ["Protected days", protectedDays],
  ])("keeps %s by their own use-by date", (_, its) => {
    const carryOvers = [carried({ parts: [its] })];
    const lapsedAfter = (leavingDate: string) => {
      const given = { leavingDate, carryOvers };
      return leftOn("2028-04-30", given) - leftOn("2028-12-01", given);
    };
    expect(lapsedAfter("2028-04-15")).toBe(0);
    // The Tier's 5 to use by 30 April are gone by then, not these.
    expect(lapsedAfter("2028-05-31")).toBe(5);
    expect(lapsedAfter("2028-06-01")).toBe(8);
  });

  it.each(["hours", "calendarDays"] as const)(
    "keeps those of a Type in %s",
    (unit) => {
      const given = {
        leavingDate: "2028-04-15",
        counting: { ...upfront, unit },
        carryOvers: [carried({ unit })],
      };
      const had = leftOn("2028-04-15", given);
      expect(leftOn("2028-05-01", given)).toBe(had);
      expect(leftOn("2028-05-01", { ...given, leavingDate: null })).toBe(
        leftOn("2028-04-30", { ...given, leavingDate: null }) - 5,
      );
    },
  );

  it("goes by the Leaving date as it is now: later or removed, they lapse, and earlier, they haven't", () => {
    const lapseOn = (leavingDate: string | null) =>
      balance("2028-06-15", { leavingDate }).entitlement.lapse;
    expect(lapseOn(null)).toBe(5);
    expect(lapseOn("2028-07-31")).toBe(5);
    expect(lapseOn("2028-04-15")).toBe(0);
  });

  it("still loses what lapsed while they were employed", () => {
    expect(
      balance("2028-12-01", { leavingDate: "2028-08-31" }).entitlement,
    ).toMatchObject({ lapse: 5, uses: [{ expired: true, unused: 5 }] });
  });
});

const on = "2028-04-20";
const leavingDate = "2028-04-25";
const reason = "won’t lapse, as the Leaving date is 25 Apr 2028";
const parts = [secondTier, passing, protectedDays];

describe("With a Leaving date still to come", () => {
  const leaver = balance(on, { leavingDate, carryOvers: [carried({ parts })] });
  const { entitlement } = leaver;
  const [carryOver] = entitlement.carryOvers!;

  it("says of each row that its days won't lapse, and warns of none", () => {
    const { carried } = balanceRowsOf(leaver, on);
    expect(carried.map(({ date, warn }) => ({ date, warn }))).toEqual(
      Array.from({ length: 4 }, () => ({ date: reason, warn: false })),
    );
  });

  it("says so of how the Entitlement is made up", () => {
    const text = madeUpText("Annual leave", entitlement, "days", leaver).map(
      (one) => readIn(one),
    );
    expect(text).toContain(
      "Carried-over days are used first. The 5 days unused won’t lapse, as the Leaving date is 25 Apr 2028.",
    );
    expect(
      text.filter((sentence) =>
        sentence.startsWith("They’re used before this year’s own. The 3 days"),
      ),
    ).toHaveLength(3);
    expect(text.join(" ")).not.toMatch(/will lapse|they lapse|until/);
  });

  it("says so to an Administrator, with nothing that wants a look or giving back", () => {
    const use = entitlement.uses![0];
    const partUses = entitlement.partUses![0];
    expect(
      carryOverStatusOf(carryOver!, employedTo(leavingDate), use, on),
    ).toEqual({
      text: `5 unused, ${reason}`,
      amber: false,
    });
    const text = carryOverEntryText(
      carryOver!,
      employedTo(leavingDate),
      use,
      rule,
      undefined,
      undefined,
      partUses,
    );
    expect(text).toContain(
      `0 days used or booked so far; the 5 days unused ${reason}.`,
    );
    expect(text).toContain(`Second Tier: 3 days, which ${reason}.`);
    expect(text.join(" ")).not.toMatch(/to use by|they lapse/);
    expect(
      carryOverFixesOf(carryOver!, employedTo(leavingDate), use, partUses),
    ).toEqual([]);
  });

  it("says a request uses them, but not that it saves any or leaves any to lapse", () => {
    const asked = leave("2028-04-24", 1);
    const { leaves, warnings } = leavesText(
      "Annual leave",
      leavesOf([leaver], "annual", asked),
    );
    expect(leaves[0]).toBe(
      `In the Leave year to 31 Dec 2028: 1 carried from 2027 (${reason}): 5 → 4 left`,
    );
    expect(warnings).toEqual([]);

    const awaiting = balance(on, { leavingDate, days: asked });
    expect(carriedUsedText([awaiting], "annual", asked, asked, on)).toEqual([]);
  });

  it("still says of days whose use-by date comes first that they lapse", () => {
    const later = balance(on, { leavingDate: "2028-08-31" });
    expect(balanceRowsOf(later, on).carried).toMatchObject([
      { date: "use by 30 Apr, 11 days to go", warn: true },
    ]);
    const asked = leave("2028-04-24", 1);
    expect(
      leavesText("Annual leave", leavesOf([later], "annual", asked)).warnings,
    ).toEqual(["4 days carried from 2027 will lapse after 30 Apr 2028."]);
    const awaiting = balance(on, { leavingDate: "2028-08-31", days: asked });
    expect(
      carriedUsedText([awaiting], "annual", asked, asked, on),
    ).toHaveLength(1);
  });
});

describe("A Leave year's end, with a Leaving date in the next", () => {
  const ending = (given: Given) =>
    balance("2028-12-01", { carryOvers: [], ...given });

  it("says what carries over won't lapse, where the Leaving date comes by its use-by date", () => {
    expect(
      yearEndText(ending({ leavingDate: "2029-04-15" }).yearEnd!, "days"),
    ).toMatchObject({
      what: "10 days will carry over · 10 days will lapse",
      detail:
        "as the Policy stands; those carried won’t lapse, as the Leaving date is 15 Apr 2029",
    });
    expect(
      yearEndText(ending({ leavingDate: "2029-05-01" }).yearEnd!, "days")
        .detail,
    ).toBe("usable to 30 Apr, as the Policy stands");
  });

  it("says it of each Tier by its own date", () => {
    const tiers = [
      { cap: 5, expiryMonths: 4 },
      { cap: 5, expiryMonths: 12 },
    ] as const;
    const { yearEnd } = ending({
      leavingDate: "2029-06-30",
      counting: { ...upfront, carryOver: { ...rule, tiers } },
    });
    expect(yearEndText(yearEnd!, "days").what).toBe(
      "5 days will carry over to 30 Apr 2029 · 5 days will carry over, and won’t lapse, as the Leaving date is 30 Jun 2029 · 10 days will lapse",
    );
  });

  it("still passes through days that outlast it", () => {
    const outlasting = carried({
      rule: { ...rule, tiers: [{ cap: 10, expiryMonths: 24 }] },
    });
    const given = { carryOvers: [outlasting] };
    const staying = ending(given);
    const leaving = ending({ ...given, leavingDate: "2029-06-30" });
    expect(staying.yearEnd).toMatchObject({ passing: 5, lapse: 10 });
    expect(leaving.yearEnd).toMatchObject({ passing: 5, lapse: 10 });
    expect(leaving.left).toBe(staying.left);
  });

  it("says nothing of one that ended with the Worker gone, though its Carry-over was made first", () => {
    const made: CarryOver = {
      ...carried({ days: 0, leftOver: 20 }),
      yearFirstDay: "2028-01-01",
      yearLastDay: "2028-12-31",
      anchor: "2029-01-01",
    };
    const gone = balance("2029-02-01", {
      leavingDate: "2028-12-31",
      carryOvers: [made],
    });
    expect(gone.left).toBe(20);
    expect(gone.yearEnd).toBeUndefined();
    expect(
      carryOverStatusOf(
        made,
        employedTo("2028-12-31"),
        undefined,
        "2029-02-01",
      ),
    ).toEqual({
      text: "20 days left, not carried",
      amber: false,
    });
    // One whose days are all Protected did carry, for a Worker still employed.
    expect(
      carryOverStatusOf(
        { ...made, leftOver: 3, parts: [protectedDays] },
        employedTo(),
        undefined,
        "2029-02-01",
      ),
    ).toBeUndefined();
  });
});

describe("A Leave year's end the Worker had left by", () => {
  const made = (
    leftOver: number,
    given: Partial<CarryOverRule> = {},
  ): CarryOver => ({
    ...carried({ days: 0, leftOver }),
    rule: { ...rule, ...given },
    yearFirstDay: "2028-01-01",
    yearLastDay: "2028-12-31",
    anchor: "2029-01-01",
  });
  const capped = (cap: number | null) => ({
    tiers: [{ cap, expiryMonths: cap === null ? null : 4 }] as const,
  });
  const saidOf = (carryOver: CarryOver, leavingDate: string | null) => ({
    status: carryOverStatusOf(
      carryOver,
      employedTo(leavingDate),
      undefined,
      "2029-02-01",
    )?.text,
    entry: carryOverEntryText(
      carryOver,
      employedTo(leavingDate),
      undefined,
      carryOver.rule,
    )[0],
    fixes: carryOverFixesOf(carryOver, employedTo(leavingDate), undefined).map(
      ({ label }) => label,
    ),
  });

  it.each([null, 5])(
    "says their days weren't carried, with a cap of %s, and offers none back",
    (cap) => {
      expect(saidOf(made(8, capped(cap)), "2028-12-31")).toEqual({
        status: "8 days left, not carried",
        entry:
          "8 days were left in the Leave year to 31 Dec 2028: none carried over, as they weren’t employed the day after it ended.",
        fixes: [],
      });
    },
  );

  it.each([true, false])(
    "says their deficit wasn't carried, where deficits carry is %s, and offers none taken off",
    (deficitCarries) => {
      expect(saidOf(made(-3, { deficitCarries }), "2028-12-31")).toEqual({
        status: "3 days over, not carried",
        entry:
          "3 days over in the Leave year to 31 Dec 2028: none carried over, as they weren’t employed the day after it ended.",
        fixes: [],
      });
    },
  );

  it.each([
    ["no Leaving date", null],
    ["a Leaving date the day after it", "2029-01-01"],
  ])("still says days lapsed or a deficit was written off with %s", (_, on) => {
    expect(saidOf(made(8, capped(null)), on)).toEqual({
      status: "8 days left lapsed",
      entry:
        "8 days were left in the Leave year to 31 Dec 2028: none carried over, so they lapsed.",
      fixes: ["Give back the 8 days that didn’t carry over"],
    });
    expect(saidOf(made(-3), on)).toEqual({
      status: "3 days over, written off",
      entry: "3 days over in the Leave year to 31 Dec 2028: written off.",
      fixes: ["Take off the 3 days written off"],
    });
  });

  it("says the same where a corrected Start date falls after the day after it", () => {
    const joinedLater = { startDate: "2029-01-02", leavingDate: null };
    const status = (carryOver: CarryOver, startDate = joinedLater.startDate) =>
      carryOverStatusOf(
        carryOver,
        { ...joinedLater, startDate },
        undefined,
        "2029-02-01",
      )?.text;
    expect(status(made(8))).toBe("8 days left, not carried");
    expect(status(made(-3, { deficitCarries: true }))).toBe(
      "3 days over, not carried",
    );
    expect(carryOverFixesOf(made(8), joinedLater, undefined)).toEqual([]);
    expect(status(made(8, capped(null)), "2029-01-01")).toBe(
      "8 days left lapsed",
    );
  });

  it("doesn't say all of a cut-down Leave year's days carried", () => {
    const cutDown = {
      ...made(8),
      cutFrom: { start: "2028-01-01", end: "2029-03-31" },
    };
    const text = (leavingDate: string | null) =>
      carryOverEntryText(
        cutDown,
        employedTo(leavingDate),
        undefined,
        rule,
      ).join(" ");
    expect(text("2028-12-31")).not.toMatch(/all that was left|now says/);
    expect(text(null)).toContain("all that was left carried over");
  });
});
