/**
 * PROTOTYPE (#706), throwaway: fake Balances with a Carry-over, and the
 * sums ADR 0073 gives them. Nothing here is real data or saved.
 */
import { addDays, isoWeekdayOf, shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";

/** A stretch of Standing Time off: `days` weekdays from `first`. */
export interface Stretch {
  first: string;
  days: number;
  state: "approved" | "requested";
}

/** The rule today's Policy would fix this year's Carry-over by. */
export interface Rule {
  /** The most days carried, or null: everything lapses. */
  cap: number | null;
  /** Months the carried days last, or null: never expire. */
  expiryMonths: number | null;
  deficitCarries: boolean;
}

export interface Scenario {
  key: string;
  name: string;
  today: string;
  bounds: { start: string; end: string };
  allowance: number;
  /** The Carry-over into this Leave year, if one was made. */
  carried?: {
    /** Signed: below nothing is a deficit. */
    days: number;
    /** What was left when the year before ended. */
    wasLeft: number;
    cap: number | null;
    /** The last day the carried days are usable, or null: never expire. */
    useBy: string | null;
  };
  standing: Stretch[];
  /** Today's rule, for what will carry out of this year. */
  rule: Rule;
  /** The Carry-over out of this year, once it has ended. */
  closed?: { carried: number; lapsed: number; useBy: string | null };
}

const year = { start: "2027-01-01", end: "2027-12-31" };
const fiveForThree: Rule = { cap: 5, expiryMonths: 3, deficitCarries: true };

export const scenarios: Scenario[] = [
  {
    key: "some-will-lapse",
    name: "February: 5 carried, 2 used, 3 at risk",
    today: "2027-02-08",
    bounds: year,
    allowance: 25,
    carried: { days: 5, wasLeft: 7.5, cap: 5, useBy: "2027-03-31" },
    standing: [
      { first: "2027-01-18", days: 1, state: "approved" },
      { first: "2027-03-01", days: 1, state: "approved" },
      { first: "2027-08-02", days: 5, state: "requested" },
    ],
    rule: fiveForThree,
  },
  {
    key: "all-used",
    name: "February: 5 carried, all booked before they expire",
    today: "2027-02-08",
    bounds: year,
    allowance: 25,
    carried: { days: 5, wasLeft: 7.5, cap: 5, useBy: "2027-03-31" },
    standing: [
      { first: "2027-01-18", days: 1, state: "approved" },
      { first: "2027-03-15", days: 5, state: "approved" },
    ],
    rule: fiveForThree,
  },
  {
    key: "last-week",
    name: "Late March: 3 carried days expire in a week",
    today: "2027-03-24",
    bounds: year,
    allowance: 25,
    carried: { days: 5, wasLeft: 7.5, cap: 5, useBy: "2027-03-31" },
    standing: [
      { first: "2027-01-18", days: 2, state: "approved" },
      { first: "2027-08-02", days: 5, state: "approved" },
    ],
    rule: fiveForThree,
  },
  {
    key: "lapsed",
    name: "May: 3 carried days lapsed on 31 March",
    today: "2027-05-12",
    bounds: year,
    allowance: 25,
    carried: { days: 5, wasLeft: 7.5, cap: 5, useBy: "2027-03-31" },
    standing: [
      { first: "2027-01-18", days: 2, state: "approved" },
      { first: "2027-08-02", days: 5, state: "approved" },
    ],
    rule: fiveForThree,
  },
  {
    key: "never-expires",
    name: "February: 5 carried, never expire",
    today: "2027-02-08",
    bounds: year,
    allowance: 25,
    carried: { days: 5, wasLeft: 5, cap: 10, useBy: null },
    standing: [{ first: "2027-01-18", days: 1, state: "approved" }],
    rule: { cap: 10, expiryMonths: null, deficitCarries: false },
  },
  {
    key: "deficit",
    name: "February: a deficit of 2 carried over",
    today: "2027-02-08",
    bounds: year,
    allowance: 25,
    carried: { days: -2, wasLeft: -2, cap: 5, useBy: "2027-03-31" },
    standing: [{ first: "2027-03-01", days: 3, state: "approved" }],
    rule: fiveForThree,
  },
  {
    key: "year-end",
    name: "November: 7.5 left, 5 will carry, 2.5 will lapse",
    today: "2027-11-16",
    bounds: year,
    allowance: 25,
    standing: [
      { first: "2027-04-05", days: 10, state: "approved" },
      { first: "2027-08-02", days: 5, state: "approved" },
      { first: "2027-12-20", days: 2, state: "approved" },
      { first: "2027-12-23", days: 0.5, state: "requested" },
    ],
    rule: fiveForThree,
  },
  {
    key: "year-end-nothing",
    name: "November: 7.5 left, the Policy carries nothing",
    today: "2027-11-16",
    bounds: year,
    allowance: 25,
    standing: [
      { first: "2027-04-05", days: 10, state: "approved" },
      { first: "2027-08-02", days: 5, state: "approved" },
      { first: "2027-12-20", days: 2.5, state: "approved" },
    ],
    rule: { cap: null, expiryMonths: null, deficitCarries: false },
  },
  {
    key: "year-end-over",
    name: "November: 2 days over, the deficit will carry",
    today: "2027-11-16",
    bounds: year,
    allowance: 25,
    standing: [
      { first: "2027-04-05", days: 15, state: "approved" },
      { first: "2027-08-02", days: 10, state: "approved" },
      { first: "2027-12-20", days: 2, state: "approved" },
    ],
    rule: fiveForThree,
  },
  {
    key: "closed",
    name: "Looking back at the closed year: 5 carried, 2.5 lapsed",
    today: "2028-02-08",
    bounds: year,
    allowance: 25,
    standing: [
      { first: "2027-04-05", days: 10, state: "approved" },
      { first: "2027-08-02", days: 5, state: "approved" },
      { first: "2027-12-20", days: 2.5, state: "approved" },
    ],
    rule: fiveForThree,
    closed: { carried: 5, lapsed: 2.5, useBy: "2028-03-31" },
  },
];

/** The dates of `days` weekdays from `first`, a half last when it's odd. */
function datesOf({ first, days }: Pick<Stretch, "first" | "days">) {
  const dates: { date: string; amount: number }[] = [];
  let date = first;
  let left = days;
  while (left > 0) {
    if (isoWeekdayOf(date) <= 5) {
      const amount = Math.min(1, left);
      dates.push({ date, amount });
      left -= amount;
    }
    date = addDays(date, 1);
  }
  return dates;
}

const sum = (amounts: number[]) => amounts.reduce((a, b) => a + b, 0);

/** Everything a variant draws of one fake Balance. */
export interface Seen {
  scenario: Scenario;
  taken: number;
  booked: number;
  awaiting: number;
  /** Allowance, the Carry-over, less its Lapse once expired. */
  entitlement: number;
  left: number;
  /** Days carried in above nothing, or 0. */
  carriedIn: number;
  /** The deficit carried in, as a positive number, or 0. */
  deficitIn: number;
  /** Carried days already used by Standing Time off before the expiry. */
  carriedUsed: number;
  /** Carried days not yet used: at risk before the expiry, lapsed after. */
  carriedUnused: number;
  /** Whether the expiry has passed. */
  expired: boolean;
  /** The last day the carried days are usable. */
  useBy: string | null;
  /** Days to the expiry, today included. */
  daysToExpiry: number | null;
  /** What's left that will still be there at the year's end. */
  leftAtYearEnd: number;
  /** What today's rule would carry out of this year, signed. */
  willCarry: number;
  /** What would lapse at the year's end. */
  willLapse: number;
  /** A deficit that would be written off at the year's end. */
  willWriteOff: number;
  /** Whether the year's end is near enough to say so (three months). */
  yearEndNear: boolean;
}

/** `scenario`'s Balance, with `extra` Standing Time off asked for on top. */
export function seenOf(scenario: Scenario, extra: Stretch[] = []): Seen {
  const { today, bounds, allowance, carried, rule } = scenario;
  const days = [...scenario.standing, ...extra].flatMap((stretch) =>
    datesOf(stretch).map((day) => ({ ...day, state: stretch.state })),
  );
  const of = (pick: (day: (typeof days)[number]) => boolean) =>
    sum(days.filter(pick).map(({ amount }) => amount));
  const awaiting = of(({ state }) => state === "requested");
  const taken = of(({ state, date }) => state !== "requested" && date < today);
  const booked = of(
    ({ state, date }) => state !== "requested" && date >= today,
  );
  const carriedIn = Math.max(0, carried?.days ?? 0);
  const deficitIn = Math.max(0, -(carried?.days ?? 0));
  const useBy = carriedIn > 0 ? (carried?.useBy ?? null) : null;
  const carriedUsed = Math.min(
    carriedIn,
    useBy === null ? of(() => true) : of(({ date }) => date <= useBy),
  );
  const carriedUnused = carriedIn - carriedUsed;
  const expired = useBy !== null && today > useBy;
  const entitlement =
    allowance + (carried?.days ?? 0) - (expired ? carriedUnused : 0);
  const left = entitlement - taken - booked - awaiting;
  const leftAtYearEnd =
    useBy !== null && !expired ? left - carriedUnused : left;
  const willCarry =
    leftAtYearEnd >= 0
      ? Math.min(rule.cap ?? 0, leftAtYearEnd)
      : rule.deficitCarries
        ? leftAtYearEnd
        : 0;
  const msToEnd = Date.parse(bounds.end) - Date.parse(today);
  return {
    scenario,
    taken,
    booked,
    awaiting,
    entitlement,
    left,
    carriedIn,
    deficitIn,
    carriedUsed,
    carriedUnused,
    expired,
    useBy,
    daysToExpiry:
      useBy === null || expired
        ? null
        : Math.round((Date.parse(useBy) - Date.parse(today)) / 86_400_000) + 1,
    leftAtYearEnd,
    willCarry,
    willLapse: Math.max(0, leftAtYearEnd - Math.max(0, willCarry)),
    willWriteOff:
      leftAtYearEnd < 0 && !rule.deficitCarries ? -leftAtYearEnd : 0,
    yearEndNear: !scenario.closed && msToEnd >= 0 && msToEnd < 92 * 86_400_000,
  };
}

/** "31 Mar": a day without its year, for a line that's short of room. */
export const dayMonth = (iso: string) => shortDayText(iso).slice(0, -5);

/** The last day days carried out of `scenario`'s year would be usable. */
export function nextUseBy({ bounds, rule }: Scenario) {
  if (rule.expiryMonths === null) return null;
  const anchor = new Date(`${addDays(bounds.end, 1)}T00:00:00Z`);
  const target = new Date(
    Date.UTC(
      anchor.getUTCFullYear(),
      anchor.getUTCMonth() + rule.expiryMonths,
      1,
    ),
  );
  const lastOfMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(anchor.getUTCDate(), lastOfMonth));
  return addDays(target.toISOString().slice(0, 10), -1);
}

/** The made-up sentences every variant's "How this is made up" shares. */
export function madeUp(seen: Seen): string[] {
  const { scenario, carriedIn, deficitIn, carriedUsed, carriedUnused } = seen;
  const { allowance, carried, bounds, closed } = scenario;
  const before = shortDayText(addDays(bounds.start, -1));
  const sentences = [
    `The Policy gives ${daysText(allowance)} of Annual leave a Leave year.`,
  ];
  if (carried && carriedIn > 0) {
    sentences.push(
      carried.wasLeft > carriedIn
        ? `${daysText(carriedIn)} carried over from the Leave year to ${before}: ${daysText(carried.wasLeft)} were left, and the Policy carried over up to ${daysText(carried.cap ?? 0)}.`
        : `${daysText(carriedIn)} carried over from the Leave year to ${before}: all that was left.`,
    );
    if (seen.useBy === null) {
      sentences.push("Carried-over days are used first, and never expire.");
    } else if (seen.expired) {
      sentences.push(
        carriedUnused > 0
          ? `They could be used until ${shortDayText(seen.useBy)}. ${daysText(carriedUsed)} were used by then, so ${daysText(carriedUnused)} lapsed.`
          : `They could be used until ${shortDayText(seen.useBy)}, and all were.`,
      );
    } else {
      sentences.push(
        carriedUnused > 0
          ? `Carried-over days are used first, until ${shortDayText(seen.useBy)}. Time off up to then uses ${daysText(carriedUsed)} of them, so ${daysText(carriedUnused)} will lapse unless more is taken by then.`
          : `Carried-over days are used first, until ${shortDayText(seen.useBy)}. Time off up to then uses them all, so none will lapse.`,
      );
    }
  }
  if (carried && deficitIn > 0) {
    sentences.push(
      `${daysText(deficitIn)} taken off: the Leave year to ${before} ended ${daysText(deficitIn)} over, and the Policy carries a deficit over.`,
    );
  }
  if (closed) {
    sentences.push(
      `When the Leave year ended, ${daysText(seen.left)} were left: ${daysText(closed.carried)} carried over into the next${closed.useBy ? `, to use by ${shortDayText(closed.useBy)}` : ""}, and ${daysText(closed.lapsed)} lapsed.`,
    );
  }
  return sentences;
}

/** What will happen at the year's end, in one sentence, or nothing to say. */
export function yearEndText(seen: Seen): string | undefined {
  const { scenario, leftAtYearEnd, willCarry, willLapse, willWriteOff } = seen;
  if (!seen.yearEndNear) return undefined;
  const end = shortDayText(scenario.bounds.end);
  const useBy = nextUseBy(scenario);
  const until = useBy ? `, to use by ${shortDayText(useBy)}` : "";
  if (leftAtYearEnd === 0) return undefined;
  if (leftAtYearEnd < 0) {
    return willWriteOff > 0
      ? `The Leave year ends on ${end}. Being ${daysText(willWriteOff)} over is written off: next year starts afresh.`
      : `The Leave year ends on ${end}. As the Policy stands, the ${daysText(-willCarry)} over come off next year’s Entitlement.`;
  }
  if (willCarry === 0) {
    return `The Leave year ends on ${end}. The Policy carries nothing over, so the ${daysText(willLapse)} left will lapse unless taken by then.`;
  }
  return willLapse > 0
    ? `The Leave year ends on ${end}. As the Policy stands, ${daysText(willCarry)} will carry over${until}, and ${daysText(willLapse)} will lapse unless taken by then.`
    : `The Leave year ends on ${end}. As the Policy stands, all ${daysText(willCarry)} left will carry over${until}.`;
}

/** What a request does to the carried days and the Balance. */
export interface Asked {
  days: number;
  /** Of its days, those on or before the expiry. */
  beforeExpiry: number;
  /** Carried days it uses that would otherwise lapse. */
  usesCarried: number;
  before: Seen;
  after: Seen;
}

export function askedOf(scenario: Scenario, request: Stretch): Asked {
  const before = seenOf(scenario);
  const after = seenOf(scenario, [request]);
  const { useBy } = before;
  return {
    days: request.days,
    beforeExpiry:
      useBy === null
        ? request.days
        : sum(
            datesOf(request)
              .filter(({ date }) => date <= useBy)
              .map(({ amount }) => amount),
          ),
    usesCarried: before.carriedUnused - after.carriedUnused,
    before,
    after,
  };
}
