/**
 * PROTOTYPE (#707), throwaway: fake Workers, their Carry-overs and
 * Adjustments, and what the Entitlements tab would say of them. In
 * memory, never saved. Today is fixed at 10 Feb 2027.
 */
import { shortDayText } from "../../lib/days";
import { signedText } from "../../lib/balances";
import { daysText } from "../../lib/policies";

export const today = "2027-02-10";

export interface Bounds {
  start: string;
  end: string;
}

/** A Type's carry-over rule, as a Policy sets it and a Carry-over stores it. */
export interface Rule {
  /** The most days carried over; null: nothing carries. */
  cap: number | null;
  /** Months into the new Leave year carried days last; null: never expire. */
  expiryMonths: number | null;
  deficitCarries: boolean;
}

/** A stored Carry-over (ADR 0073), with the use the Lapse is worked out from. */
export interface CarryOver {
  closed: Bounds;
  anchor: string;
  rule: Rule;
  allowance: number;
  /** The closed year's Balance. */
  left: number;
  /** The days carried, signed. */
  days: number;
  /** Standing days of the Type from the anchor to the last day before expiry. */
  usedByExpiry: number;
  made: string;
  fixedAgain?: { on: string; why: string; was: number };
}

export interface Made {
  id: string;
  days: number;
  reason: string;
  by: string;
  on: string;
  year: "this" | "next";
}

export interface Cell {
  type: { id: string; name: string };
  allowance: number;
  proRated?: { days: number; why: string };
  /** Today's Effective Policy's rule, which the forecast goes by. */
  policy: Rule;
  /** Standing days in the Leave year today falls in. */
  used: number;
  carryOver?: CarryOver;
  /** Why there's no Carry-over, where there's none. */
  none?: string;
  adjustments: Made[];
}

export interface Worker {
  id: string;
  name: string;
  account: string;
  country: string;
  current: Bounds;
  next: Bounds;
  cells: Cell[];
}

const annual = { id: "annual", name: "Annual leave" };
const study = { id: "study", name: "Study leave" };
const volunteering = { id: "volunteering", name: "Volunteering" };
const birthday = { id: "birthday", name: "Birthday leave" };
const lieu = { id: "lieu", name: "Time off in lieu" };
const y2026 = { start: "2026-01-01", end: "2026-12-31" };
const y2027 = { start: "2027-01-01", end: "2027-12-31" };
const y2028 = { start: "2028-01-01", end: "2028-12-31" };
const five3: Rule = { cap: 5, expiryMonths: 3, deficitCarries: false };
const nothing: Rule = { cap: null, expiryMonths: null, deficitCarries: false };

const carried = (
  rule: Rule,
  left: number,
  days: number,
  usedByExpiry = 0,
  allowance = 25,
): CarryOver => ({
  closed: y2026,
  anchor: "2027-01-01",
  rule,
  allowance,
  left,
  days,
  usedByExpiry,
  made: "2027-01-01",
});

const studyCell = (left: number): Cell => ({
  type: study,
  allowance: 5,
  policy: nothing,
  used: 0,
  carryOver: carried(nothing, left, 0, 0, 5),
  adjustments: [],
});

const banked: Rule = { cap: 5, expiryMonths: null, deficitCarries: false };

/** Three more Types that count, to see how each variant copes with five. */
const more = (lieuLeft: number): Cell[] => [
  {
    type: volunteering,
    allowance: 2,
    policy: nothing,
    used: 0,
    carryOver: carried(nothing, 1, 0, 0, 2),
    adjustments: [],
  },
  {
    type: birthday,
    allowance: 1,
    policy: nothing,
    used: 0,
    carryOver: carried(nothing, 0, 0, 0, 1),
    adjustments: [],
  },
  {
    type: lieu,
    allowance: 0,
    policy: banked,
    used: 1,
    carryOver: carried(banked, lieuLeft, Math.min(lieuLeft, 5), 0, 0),
    adjustments: [],
  },
];

const uk = (
  id: string,
  name: string,
  account: string,
  cells: Cell[],
  country = "United Kingdom",
): Worker => ({
  id,
  name,
  account,
  country,
  current: y2027,
  next: y2028,
  cells,
});

export const workers: Worker[] = [
  uk("asha", "Asha Patel", "Acme", [
    {
      type: annual,
      allowance: 25,
      policy: five3,
      used: 6,
      carryOver: carried(five3, 7.5, 5, 2),
      adjustments: [],
    },
    studyCell(2),
    ...more(6.5),
  ]),
  uk("ben", "Ben Okafor", "Acme", [
    {
      type: annual,
      allowance: 25,
      // The Policy was edited on 3 Feb: it doesn't reach back.
      policy: { cap: 10, expiryMonths: 6, deficitCarries: false },
      used: 9,
      carryOver: carried(five3, 3, 3, 3),
      adjustments: [],
    },
    studyCell(0),
    ...more(2),
  ]),
  uk("chloe", "Chloe Martin", "Globex", [
    {
      type: annual,
      allowance: 28,
      policy: { cap: 5, expiryMonths: null, deficitCarries: true },
      used: 4,
      carryOver: carried(
        { cap: 5, expiryMonths: null, deficitCarries: true },
        -2,
        -2,
        0,
        28,
      ),
      adjustments: [],
    },
  ]),
  uk("dan", "Dan Evans", "Acme", [
    {
      type: annual,
      allowance: 25,
      policy: five3,
      used: 2,
      carryOver: carried(five3, -1.5, 0),
      adjustments: [],
    },
    studyCell(5),
  ]),
  uk(
    "farid",
    "Farid Rahman",
    "Initech",
    [
      {
        type: annual,
        allowance: 20,
        policy: nothing,
        used: 0,
        carryOver: carried(nothing, 6, 0, 0, 20),
        adjustments: [],
      },
    ],
    "Ireland",
  ),
  {
    id: "grace",
    name: "Grace Dubois",
    account: "Globex",
    country: "France",
    current: { start: "2026-04-01", end: "2027-03-31" },
    next: { start: "2027-04-01", end: "2028-03-31" },
    cells: [
      {
        type: annual,
        allowance: 25,
        policy: five3,
        used: 16,
        carryOver: {
          closed: { start: "2025-04-01", end: "2026-03-31" },
          anchor: "2026-04-01",
          rule: five3,
          allowance: 25,
          left: 4,
          days: 4,
          usedByExpiry: 3,
          made: "2026-04-01",
        },
        adjustments: [],
      },
    ],
  },
  uk(
    "hugo",
    "Hugo Lindqvist",
    "Unallocated",
    [
      {
        type: annual,
        allowance: 25,
        proRated: { days: 24, why: "started 18 Jan 2027" },
        policy: five3,
        used: 0,
        none: "Started on 18 Jan 2027, after the Leave year before had ended.",
        adjustments: [],
      },
    ],
    "Sweden",
  ),
  uk("imogen", "Imogen Clarke", "Acme", [
    {
      type: annual,
      allowance: 25,
      policy: five3,
      used: 3,
      carryOver: {
        ...carried(five3, 6.5, 5, 3),
        fixedAgain: {
          on: "2027-01-14",
          why: "2.5 days of Annual leave in December 2026 were cancelled",
          was: 4,
        },
      },
      adjustments: [
        {
          id: "seed-1",
          days: 1.5,
          reason:
            "Agreed with her manager: the 1.5 days over the cap are restored.",
          by: "Sam Administrator",
          on: "2027-01-20",
          year: "this",
        },
      ],
    },
    studyCell(1),
    ...more(0),
  ]),
  uk("jonas", "Jonas Weber", "Globex", [
    {
      type: annual,
      allowance: 28,
      policy: { cap: 3, expiryMonths: 1, deficitCarries: false },
      used: 1,
      carryOver: carried(
        { cap: 3, expiryMonths: 1, deficitCarries: false },
        3,
        3,
        1,
        28,
      ),
      adjustments: [],
    },
  ]),
];

export const types = [annual, study, volunteering, birthday, lieu];

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (day: string) => new Date(`${day}T00:00:00Z`);

/** The last day carried days may be used: the day before the anchor plus N months. */
export function expiryOf({ anchor, rule, days }: CarryOver) {
  if (days <= 0 || rule.expiryMonths === null) return undefined;
  const date = utc(anchor);
  // Anchors here are all the 1st, so day 0 of the month N on is the day before.
  return iso(
    new Date(
      Date.UTC(
        date.getUTCFullYear(),
        date.getUTCMonth() + rule.expiryMonths,
        0,
      ),
    ),
  );
}

/** A day without its year where that's today's: "31 Mar", "30 Jun 2026". */
export const dayShort = (day: string) =>
  day.slice(0, 4) === today.slice(0, 4)
    ? shortDayText(day).replace(/ \d{4}$/, "")
    : shortDayText(day);

export const ruleText = ({ cap, expiryMonths, deficitCarries }: Rule) =>
  [
    cap === null
      ? "Nothing carries over"
      : `Up to ${daysText(cap)} carry over${
          expiryMonths === null
            ? ", and never expire"
            : `, for ${expiryMonths} ${expiryMonths === 1 ? "month" : "months"}`
        }`,
    deficitCarries ? "a deficit carries" : "a deficit is written off",
  ].join(" · ");

const sameRule = (a: Rule, b: Rule) =>
  a.cap === b.cap &&
  a.expiryMonths === b.expiryMonths &&
  a.deficitCarries === b.deficitCarries;

/** Everything the tab says of one Worker's Type, worked out from the fake records. */
export interface Seen {
  worker: Worker;
  cell: Cell;
  base: number;
  carryOver?: CarryOver;
  /** Days over the cap (or all of them, where nothing carries) that lapsed at the year's end. */
  cappedOff: number;
  /** A deficit that didn't carry. */
  writtenOff: number;
  expiry?: string;
  expired: boolean;
  /** Carried days not yet used, which lapse after the expiry. */
  atRisk: number;
  /** Carried days that lapsed on the expiry. */
  lapsed: number;
  /** Whether today's Policy differs from the rule the Carry-over was fixed with. */
  policyMoved: boolean;
  adjusted: number;
  entitlement: number;
  nextEntitlement: number;
  /** In the Leave year's last three months: what would carry over, as the Policy stands. */
  forecast?: { on: string; left: number; carries: number; lapses: number };
}

export function seenOf(worker: Worker, cell: Cell): Seen {
  const carryOver = cell.carryOver;
  const base = cell.proRated?.days ?? cell.allowance;
  const expiry = carryOver && expiryOf(carryOver);
  const expired = expiry !== undefined && today > expiry;
  const unused = carryOver
    ? Math.max(0, carryOver.days - carryOver.usedByExpiry)
    : 0;
  const lapsed = expired ? unused : 0;
  const sum = (year: Made["year"]) =>
    cell.adjustments
      .filter((made) => made.year === year)
      .reduce((total, made) => total + made.days, 0);
  const adjusted = sum("this");
  const entitlement = base + (carryOver?.days ?? 0) - lapsed + adjusted;
  const season = utc(worker.next.start);
  season.setUTCMonth(season.getUTCMonth() - 3);
  let forecast: Seen["forecast"];
  if (today >= iso(season)) {
    const left = entitlement - cell.used;
    const { cap, deficitCarries } = cell.policy;
    const carries =
      left < 0 ? (deficitCarries ? left : 0) : Math.min(left, cap ?? 0);
    forecast = {
      on: worker.current.end,
      left,
      carries,
      lapses: left > 0 ? left - carries : 0,
    };
  }
  return {
    worker,
    cell,
    base,
    carryOver,
    cappedOff:
      carryOver && carryOver.left > 0 ? carryOver.left - carryOver.days : 0,
    writtenOff:
      carryOver && carryOver.left < 0 && carryOver.days === 0
        ? -carryOver.left
        : 0,
    expiry,
    expired,
    atRisk: expiry !== undefined && !expired ? unused : 0,
    lapsed,
    policyMoved:
      carryOver !== undefined && !sameRule(carryOver.rule, cell.policy),
    adjusted,
    entitlement,
    nextEntitlement: cell.allowance + sum("next"),
    forecast,
  };
}

/** The Entitlement's sum as the cell says it: "25 +5 carried −2 lapsed +1.5". */
export function sumOf(seen: Seen) {
  const { cell, carryOver, lapsed } = seen;
  const parts = [String(cell.allowance)];
  if (cell.proRated) parts.push(`→ ${cell.proRated.days} pro-rated`);
  if (carryOver && carryOver.days !== 0)
    parts.push(`${signedText(carryOver.days)} carried`);
  if (lapsed) parts.push(`${signedText(-lapsed)} lapsed`);
  for (const made of cell.adjustments)
    if (made.year === "this") parts.push(signedText(made.days));
  return parts.length > 1 ? parts.join(" ") : undefined;
}

/** The one thing most worth saying of a Carry-over, and whether it wants attention. */
export function statusOf(
  seen: Seen,
): { text: string; amber: boolean } | undefined {
  const { carryOver, cappedOff, writtenOff, expiry, atRisk, lapsed, expired } =
    seen;
  if (!carryOver) return undefined;
  if (lapsed)
    return {
      text: `${daysText(lapsed)} lapsed ${dayShort(expiry!)}`,
      amber: true,
    };
  if (atRisk)
    return {
      text: `${atRisk} unused, use by ${dayShort(expiry!)}`,
      amber: true,
    };
  if (cappedOff)
    return { text: `${daysText(cappedOff)} over the cap lapsed`, amber: false };
  if (writtenOff)
    return { text: `${daysText(writtenOff)} over, written off`, amber: false };
  if (carryOver.days < 0)
    return { text: `${daysText(-carryOver.days)} over, carried`, amber: false };
  if (carryOver.days > 0)
    return {
      text: expired ? `all used by ${dayShort(expiry!)}` : "all in use",
      amber: false,
    };
  return undefined;
}

/** What a Carry-over did, in sentences, as the System's record of it. */
export function carryOverSentences(seen: Seen): string[] {
  const { carryOver, cappedOff, writtenOff, expiry, expired, atRisk, lapsed } =
    seen;
  if (!carryOver) return [];
  const year = `the Leave year to ${shortDayText(carryOver.closed.end)}`;
  const lines: string[] = [];
  if (carryOver.left < 0)
    lines.push(
      carryOver.days < 0
        ? `${daysText(-carryOver.left)} over in ${year}: carried over, and comes off this year’s.`
        : `${daysText(writtenOff)} over in ${year}: written off.`,
    );
  else if (carryOver.left === 0) lines.push(`Nothing was left in ${year}.`);
  else
    lines.push(
      `${daysText(carryOver.left)} were left in ${year}: ${
        carryOver.days
          ? `${carryOver.days} carried over`
          : "nothing carried over"
      }${cappedOff ? `, ${cappedOff} lapsed` : ""}.`,
    );
  if (expiry && lapsed)
    lines.push(
      `${carryOver.usedByExpiry} used by ${shortDayText(expiry)}; ${daysText(lapsed)} lapsed.`,
    );
  else if (expiry && expired)
    lines.push(`All used by ${shortDayText(expiry)}.`);
  else if (expiry)
    lines.push(
      atRisk
        ? `${carryOver.usedByExpiry} used or booked so far; ${atRisk} more to use by ${shortDayText(expiry)}, or they lapse.`
        : `All used or booked before ${shortDayText(expiry)}.`,
    );
  else if (carryOver.days > 0) lines.push("They never expire.");
  return lines;
}

/** An Adjustment the dialog offers to fill in, to put a Carry-over right. */
export interface Fix {
  label: string;
  days: number;
  reason: string;
}

export function fixesOf(seen: Seen): Fix[] {
  const { carryOver, cappedOff, writtenOff, lapsed, expiry } = seen;
  if (!carryOver) return [];
  const year = `the Leave year to ${shortDayText(carryOver.closed.end)}`;
  const fixes: Fix[] = [];
  if (cappedOff)
    fixes.push({
      label: `Give back the ${daysText(cappedOff)} that didn’t carry over`,
      days: cappedOff,
      reason: `${daysText(cappedOff)} left from ${year} that didn’t carry over, given back.`,
    });
  if (lapsed)
    fixes.push({
      label: `Give back the ${daysText(lapsed)} that lapsed on ${dayShort(expiry!)}`,
      days: lapsed,
      reason: `${daysText(lapsed)} carried over that lapsed on ${shortDayText(expiry!)}, given back.`,
    });
  if (writtenOff)
    fixes.push({
      label: `Take off the ${daysText(writtenOff)} written off`,
      days: -writtenOff,
      reason: `${daysText(writtenOff)} over in ${year}, taken from this year’s.`,
    });
  if (carryOver.days < 0)
    fixes.push({
      label: `Write off the ${daysText(-carryOver.days)} carried over as a deficit`,
      days: -carryOver.days,
      reason: `${daysText(-carryOver.days)} over in ${year}, written off.`,
    });
  return fixes;
}

/** Every Worker's Type, flat. */
export const allSeen = (list: readonly Worker[]) =>
  list.flatMap((worker) => worker.cells.map((cell) => seenOf(worker, cell)));

/** A Leave year's dates: "1 Jan 2027 – 31 Dec 2027". */
export const yearText = ({ start, end }: Bounds) =>
  `${shortDayText(start)} – ${shortDayText(end)}`;
