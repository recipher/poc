/**
 * PROTOTYPE (#659), throwaway: a placeholder model of one Worker's Leave and
 * Absence, in memory. It follows what #655, #656 and #658 settled (Types and
 * their settings, Working days and Half days, the five states) and guesses
 * the Entitlement (#661): a flat number of days per calendar leave year.
 */

export type Iso = string;
export type Family = "Leave" | "Absence";
export type State =
  "Requested" | "Approved" | "Declined" | "Cancelled" | "Recorded";

export type Type = {
  id: string;
  name: string;
  family: Family;
  /** Needs approval in advance. */
  approval: boolean;
  /** How far back the Worker may start it: not at all, N days, or any. */
  backdating: "none" | number | "unlimited";
  /** Days a leave year, when it counts against an Entitlement. */
  entitlement?: number;
};

export type TimeOff = {
  id: string;
  typeId: string;
  start: Iso;
  /** No end date: an open Absence, counted up to today. */
  end: Iso | null;
  /** The first day starts in the afternoon. */
  fromAfternoon: boolean;
  /** The last day ends after the morning. */
  untilMidday: boolean;
  state: State;
  history: { on: Iso; by: string; what: string }[];
};

export type Draft = Pick<
  TimeOff,
  "typeId" | "start" | "end" | "fromAfternoon" | "untilMidday"
>;

export const worker = {
  name: "Amara Okafor",
  country: "GB",
  countryName: "United Kingdom",
  region: "England",
  account: "Acme Robotics",
};
export const approver = "Priya Shah";

export const types: Type[] = [
  {
    id: "annual",
    name: "Annual leave",
    family: "Leave",
    approval: true,
    backdating: "none",
    entitlement: 28,
  },
  {
    id: "study",
    name: "Study leave",
    family: "Leave",
    approval: true,
    backdating: "none",
    entitlement: 5,
  },
  {
    id: "unpaid",
    name: "Unpaid leave",
    family: "Leave",
    approval: true,
    backdating: "none",
  },
  {
    id: "sick",
    name: "Sickness",
    family: "Absence",
    approval: false,
    backdating: 7,
  },
  {
    id: "appointment",
    name: "Medical appointment",
    family: "Absence",
    approval: false,
    backdating: 30,
  },
];
export const typeOf = (id: string) => types.find((type) => type.id === id)!;

/** England's Holidays, the Account's Closures and its Worked Holidays. */
const holidays: Record<Iso, string> = {
  "2026-01-01": "New Year’s Day",
  "2026-04-03": "Good Friday",
  "2026-04-06": "Easter Monday",
  "2026-05-04": "Early May bank holiday",
  "2026-05-25": "Spring bank holiday",
  "2026-08-31": "Summer bank holiday",
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (substitute day)",
  "2027-01-01": "New Year’s Day",
  "2027-03-26": "Good Friday",
  "2027-03-29": "Easter Monday",
  "2027-05-03": "Early May bank holiday",
  "2027-05-31": "Spring bank holiday",
  "2027-08-30": "Summer bank holiday",
  "2027-12-27": "Christmas Day (substitute day)",
  "2027-12-28": "Boxing Day (substitute day)",
};
const closures: Record<Iso, string> = {
  "2026-12-29": "Christmas shutdown",
  "2026-12-30": "Christmas shutdown",
  "2026-12-31": "Christmas shutdown",
};
const workedHolidays = new Set<Iso>(["2026-08-31"]);

// Dates, as UTC days.
const date = (iso: Iso) => new Date(`${iso}T00:00:00Z`);
const isoOf = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: Iso, days: number) => {
  const d = date(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return isoOf(d);
};
export const yearOf = (iso: Iso) => Number(iso.slice(0, 4));
export function eachDay(from: Iso, to: Iso) {
  const days: Iso[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}
/** 0 is Monday. */
export const weekdayOf = (iso: Iso) => (date(iso).getUTCDay() + 6) % 7;
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    ...options,
  });
  return (iso: Iso) => formatter.format(date(iso)).replace(",", "");
};
export const fmtDay = format({
  weekday: "short",
  day: "numeric",
  month: "short",
});
export const fmtFull = format({
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
export const fmtMonth = format({ month: "long" });
export const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export type DayKind =
  | { kind: "working"; note?: string }
  | { kind: "weekend" }
  | { kind: "holiday"; name: string }
  | { kind: "closure"; name: string };

/** What a day is to this Worker (#656). */
export function dayKind(iso: Iso): DayKind {
  if (weekdayOf(iso) > 4) return { kind: "weekend" };
  if (closures[iso]) return { kind: "closure", name: closures[iso] };
  const holiday = holidays[iso];
  if (holiday) {
    return workedHolidays.has(iso)
      ? {
          kind: "working",
          note: `${holiday}, a Worked Holiday at ${worker.account}`,
        }
      : { kind: "holiday", name: holiday };
  }
  return { kind: "working" };
}

export const isLive = (t: TimeOff) =>
  t.state === "Requested" || t.state === "Approved" || t.state === "Recorded";

type Half = "am" | "pm";
/** The halves of each day a piece of time off covers, an open one up to today. */
function halvesOf(t: Draft, today: Iso) {
  const end = t.end ?? (t.start > today ? t.start : today);
  const halves: { day: Iso; half: Half }[] = [];
  for (const day of eachDay(t.start, end)) {
    if (!(day === t.start && t.fromAfternoon)) halves.push({ day, half: "am" });
    if (!(day === end && t.untilMidday && t.end !== null)) {
      halves.push({ day, half: "pm" });
    }
  }
  return halves;
}
const key = ({ day, half }: { day: Iso; half: Half }) => `${day}:${half}`;

/** Who holds each half day: live time off only. */
export function held(all: TimeOff[], today: Iso, except?: string) {
  const map = new Map<string, TimeOff>();
  // Closed time off first, so an open Absence never takes a half that's held.
  const ordered = [...all].sort(
    (a, b) => Number(a.end === null) - Number(b.end === null),
  );
  for (const t of ordered) {
    if (!isLive(t) || t.id === except) continue;
    for (const half of halvesOf(t, today)) {
      if (!map.has(key(half))) map.set(key(half), t);
    }
  }
  return map;
}

/**
 * The Working days a piece of time off counts, day by day. An open Absence
 * doesn't count halves other live time off holds (#658).
 */
export function countedDays(
  t: Draft & { id?: string },
  all: TimeOff[],
  today: Iso,
) {
  const others = t.end === null ? held(all, today, t.id) : undefined;
  const byDay = new Map<Iso, number>();
  for (const half of halvesOf(t, today)) {
    if (dayKind(half.day).kind !== "working") continue;
    if (others?.has(key(half))) continue;
    byDay.set(half.day, (byDay.get(half.day) ?? 0) + 0.5);
  }
  return [...byDay].map(([day, amount]) => ({ day, amount }));
}
export const countOf = (
  t: Draft & { id?: string },
  all: TimeOff[],
  today: Iso,
) => countedDays(t, all, today).reduce((sum, { amount }) => sum + amount, 0);

/** What a range passes over without counting, to say why. */
export function skipped(t: Draft, today: Iso) {
  const end = t.end ?? today;
  let weekend = 0;
  const named = new Set<string>();
  for (const day of eachDay(t.start, end)) {
    const kind = dayKind(day);
    if (kind.kind === "weekend") weekend++;
    else if (kind.kind !== "working") named.add(kind.name);
  }
  return [
    ...(weekend
      ? [`${weekend} weekend ${weekend === 1 ? "day" : "days"}`]
      : []),
    ...named,
  ];
}

export type Balance = {
  type: Type;
  year: number;
  entitlement: number;
  taken: number;
  booked: number;
  pending: number;
  remaining: number;
};

/** A counted Type's balance for one leave year (a calendar year, for now). */
export function balanceOf(
  type: Type,
  year: number,
  all: TimeOff[],
  today: Iso,
) {
  const balance: Balance = {
    type,
    year,
    entitlement: type.entitlement ?? 0,
    taken: 0,
    booked: 0,
    pending: 0,
    remaining: 0,
  };
  for (const t of all) {
    if (t.typeId !== type.id || !isLive(t)) continue;
    for (const { day, amount } of countedDays(t, all, today)) {
      if (yearOf(day) !== year) continue;
      if (t.state === "Requested") balance.pending += amount;
      else if (day < today) balance.taken += amount;
      else balance.booked += amount;
    }
  }
  balance.remaining =
    balance.entitlement - balance.taken - balance.booked - balance.pending;
  return balance;
}
export const balances = (year: number, all: TimeOff[], today: Iso) =>
  types
    .filter((type) => type.entitlement !== undefined)
    .map((type) => balanceOf(type, year, all, today));

/** The earliest day the Worker may start this Type on. */
export function earliestStart(type: Type, today: Iso): Iso | undefined {
  if (type.backdating === "unlimited") return undefined;
  return type.backdating === "none" ? today : addDays(today, -type.backdating);
}

export type Check = {
  count: number;
  /** Why the Worker can't enter it. */
  errors: string[];
  /** What they should know but may still do. */
  warnings: string[];
  /** Days counted in each leave year, when it spans two. */
  perYear: { year: number; count: number; remainingAfter?: number }[];
  /** The state it would start in. */
  becomes: State;
};

/** Whether the Worker may enter this, fresh or in place of `replacing`. */
export function check(
  draft: Draft,
  all: TimeOff[],
  today: Iso,
  replacing?: string,
): Check {
  const type = typeOf(draft.typeId);
  const errors: string[] = [];
  const warnings: string[] = [];
  const end = draft.end;
  if (end !== null && end < draft.start) {
    errors.push("The last day is before the first.");
  }
  if (end === draft.start && draft.fromAfternoon && draft.untilMidday) {
    errors.push("One day is the morning or the afternoon, not neither.");
  }
  if (end === null && (type.approval || draft.start > today)) {
    errors.push(
      type.approval
        ? `${type.name} needs a last day.`
        : "Only an Absence that has started can be left without a last day.",
    );
  }
  // A first day that isn't moving was allowed when it was entered.
  const moved = all.find((t) => t.id === replacing)?.start !== draft.start;
  const earliest = earliestStart(type, today);
  if (moved && earliest && draft.start < earliest) {
    errors.push(
      type.backdating === "none"
        ? `${type.name} can’t start in the past.`
        : `${type.name} can be reported up to ${type.backdating} days back, from ${fmtDay(earliest)}.`,
    );
  }
  const others = all.filter((t) => t.id !== replacing);
  const perYear: Check["perYear"] = [];
  let count = 0;
  if (errors.length === 0) {
    const holders = held(others, today);
    const clash = new Set<TimeOff>();
    if (end !== null) {
      for (const half of halvesOf(draft, today)) {
        const holder = holders.get(key(half));
        if (holder) clash.add(holder);
      }
    }
    for (const t of clash) {
      errors.push(
        `It overlaps your ${typeOf(t.typeId).name} (${t.state}) of ${rangeText(t)}.`,
      );
    }
    const counted = countedDays(draft, others, today);
    count = counted.reduce((sum, { amount }) => sum + amount, 0);
    if (count === 0 && clash.size === 0) {
      errors.push("There are no Working days in it.");
    }
    for (const { day, amount } of counted) {
      const year = yearOf(day);
      const entry = perYear.find((entry) => entry.year === year);
      if (entry) entry.count += amount;
      else perYear.push({ year, count: amount });
    }
    if (type.entitlement !== undefined) {
      for (const entry of perYear) {
        entry.remainingAfter =
          balanceOf(type, entry.year, others, today).remaining - entry.count;
        if (entry.remainingAfter < 0) {
          warnings.push(
            `That’s ${days(-entry.remainingAfter)} more ${type.name} than you have left in ${entry.year}.`,
          );
        }
      }
    }
  }
  return {
    count,
    errors,
    warnings,
    perYear,
    becomes: type.approval ? "Requested" : "Recorded",
  };
}

/** "Mon 15 Jun – Fri 19 Jun 2026", with its Half days. */
export function rangeText(t: Draft) {
  if (t.end === null) return `${fmtFull(t.start)}, no last day yet`;
  if (t.end === t.start) {
    const half = t.fromAfternoon
      ? ", afternoon"
      : t.untilMidday
        ? ", morning"
        : "";
    return `${fmtFull(t.start)}${half}`;
  }
  const from =
    yearOf(t.start) === yearOf(t.end) ? fmtDay(t.start) : fmtFull(t.start);
  return `${from}${t.fromAfternoon ? " (afternoon)" : ""} – ${fmtFull(t.end)}${t.untilMidday ? " (morning)" : ""}`;
}

export type Action = "change" | "withdraw" | "cancel" | "giveBack" | "end";

/** What the Worker may do to their own time off (#658). */
export function actionsFor(t: TimeOff, today: Iso): Action[] {
  const type = typeOf(t.typeId);
  if (t.state === "Requested") return ["change", "withdraw"];
  if (t.state === "Approved") {
    if (t.start > today) return ["giveBack", "cancel"];
    return t.end !== null && t.end >= today ? ["giveBack"] : [];
  }
  if (t.state === "Recorded") {
    const earliest = earliestStart(type, today);
    const within = !earliest || t.start >= earliest;
    return [
      ...(t.end === null ? (["end"] as const) : []),
      ...(within ? (["change", "cancel"] as const) : []),
    ];
  }
  return [];
}

/**
 * Giving back days still to come of Approved Leave: the new dates sit inside
 * the old, and only days from today on are given up.
 */
export function checkGiveBack(
  t: TimeOff,
  draft: Draft,
  all: TimeOff[],
  today: Iso,
) {
  const errors: string[] = [];
  const end = draft.end ?? t.end!;
  if (end < draft.start) errors.push("The last day is before the first.");
  if (draft.start < t.start || end > t.end!) {
    errors.push("Adding or moving days is a new request.");
  }
  if (draft.start !== t.start && t.start < today) {
    errors.push("It has begun: only days still to come can be given back.");
  }
  if (end < t.end! && end < addDays(today, -1)) {
    errors.push("Days gone can’t be given back.");
  }
  const before = countOf(t, all, today);
  const after = errors.length
    ? before
    : countOf({ ...draft, id: t.id }, all, today);
  if (!errors.length && after === 0) {
    errors.push("That gives it all back: cancel it instead.");
  }
  if (!errors.length && after === before) {
    errors.push("Nothing is given back.");
  }
  return { errors, givenBack: before - after, count: after };
}

export const initialToday: Iso = "2026-06-10";

const seed = (
  id: string,
  typeId: string,
  start: Iso,
  end: Iso | null,
  state: State,
  on: Iso,
  halves: Partial<Pick<TimeOff, "fromAfternoon" | "untilMidday">> = {},
): TimeOff => {
  const type = typeOf(typeId);
  const history = [
    {
      on,
      by: worker.name,
      what: type.approval ? "Requested" : "Reported",
    },
  ];
  if (state === "Approved" || state === "Declined") {
    history.push({ on: addDays(on, 1), by: approver, what: state });
  }
  if (state === "Cancelled") {
    history.push({ on: addDays(on, 2), by: worker.name, what: "Cancelled" });
  }
  return {
    id,
    typeId,
    start,
    end,
    fromAfternoon: false,
    untilMidday: false,
    ...halves,
    state,
    history,
  };
};

export const initialTimeOff: TimeOff[] = [
  seed("t1", "annual", "2026-02-16", "2026-02-20", "Approved", "2026-01-12"),
  seed("t2", "sick", "2026-03-10", "2026-03-11", "Recorded", "2026-03-10"),
  seed("t3", "annual", "2026-04-02", "2026-04-07", "Approved", "2026-03-02", {
    fromAfternoon: true,
  }),
  seed("t4", "unpaid", "2026-05-05", "2026-05-06", "Cancelled", "2026-04-20"),
  seed("t5", "study", "2026-05-13", "2026-05-13", "Approved", "2026-04-27"),
  seed(
    "t6",
    "appointment",
    "2026-05-21",
    "2026-05-21",
    "Recorded",
    "2026-05-21",
    {
      untilMidday: true,
    },
  ),
  seed("t7", "annual", "2026-06-15", "2026-06-19", "Approved", "2026-05-11"),
  seed("t8", "annual", "2026-07-20", "2026-07-31", "Declined", "2026-06-01"),
  seed("t9", "annual", "2026-08-24", "2026-09-01", "Requested", "2026-06-08"),
  seed("t10", "annual", "2026-12-23", "2027-01-04", "Approved", "2026-06-02"),
];
