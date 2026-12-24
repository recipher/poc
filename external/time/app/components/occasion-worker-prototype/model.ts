/**
 * PROTOTYPE, throwaway: made-up Workers in memory, and their Occasions'
 * and Rolling periods' Balances, worked out as
 * ADR 0103 and Time's glossary have it.
 * Amounts are days, minutes (hours) or calendar days (weeks).
 */
import { addDays, addMonths, datesText, shortDayText } from "../../lib/days";
import { hoursText } from "../../lib/policies";
import type { TimeOffState } from "../../lib/time-off";
import { dayOf, type WorkingCalendar } from "../../lib/working-days";

export const today = "2026-12-24";

export type Unit = "days" | "hours" | "weeks";
export interface Setting {
  /** `null`: no fixed amount. */
  allowance: number | null;
  /** Weeks from the Occasion's date, that date being the first day. */
  deadline: { kind: "start" | "finish"; weeks: number } | null;
  mostBlocks?: number;
}
export interface CaseDef extends Setting {
  name: string;
}
export type Counting =
  | { per: "leaveYear"; allowance: number }
  | { per: "occasion"; cases: CaseDef[] }
  | { per: "occasion"; single: Setting }
  | {
      per: "rolling";
      allowance: number;
      months: number;
      direction: "forward" | "backward";
    };
export interface PType {
  id: string;
  name: string;
  colour: number;
  unit: Unit;
  approval: boolean;
  counting: Counting;
}
export interface Occasion {
  id: string;
  typeId: string;
  caseName?: string;
  date: string;
  setting: Setting;
}
export interface Piece {
  id: string;
  typeId: string;
  occasionId?: string;
  firstDay: string;
  lastDay: string;
  state: TimeOffState;
}
export interface Adjustment {
  typeId: string;
  date: string;
  amount: number;
  reason: string;
}
export interface State {
  occasions: Occasion[];
  pieces: Piece[];
}
export interface Person {
  key: string;
  name: string;
  place: string;
  calendar: WorkingCalendar;
  types: PType[];
  adjustments: Adjustment[];
  start: State;
  /** What "a request waiting" adds. */
  asked: State;
}

const calendar = (holidays: Record<string, string>): WorkingCalendar => ({
  workingWeek: [1, 2, 3, 4, 5],
  holidays,
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
});
const christmas = {
  "2026-12-25": "Christmas Day",
  "2027-01-01": "New Year’s Day",
};
const start4 = { kind: "start", weeks: 4 } as const;
const close = "Death of a partner, parent or child";
const illness = "Serious illness, hospital stay or surgery of a relative";
const piece = (
  id: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
  state: TimeOffState = "approved",
  occasionId?: string,
): Piece => ({ id, typeId, firstDay, lastDay, state, occasionId });

const annual = (allowance: number): PType => ({
  id: "annual",
  name: "Annual leave",
  colour: 0,
  unit: "days",
  approval: true,
  counting: { per: "leaveYear", allowance },
});
const holiday = () => [
  piece("h1", "annual", "2026-08-03", "2026-08-14"),
  piece("h2", "annual", "2026-04-07", "2026-04-10"),
  piece("h3", "annual", "2027-03-22", "2027-03-25"),
];

export const people: Person[] = [
  {
    key: "es",
    name: "Lucía Ortega",
    place: "Spain: leave for each Occasion, by Case",
    calendar: calendar({ ...christmas, "2027-01-06": "Epiphany" }),
    adjustments: [],
    types: [
      annual(22),
      {
        id: "family",
        name: "Family and personal leave",
        colour: 2,
        unit: "days",
        approval: true,
        counting: {
          per: "occasion",
          cases: [
            { name: close, allowance: 10, deadline: start4 },
            {
              name: "Death of another relative",
              allowance: 3,
              deadline: start4,
            },
            {
              name: "Death of another relative, with travel",
              allowance: 5,
              deadline: start4,
            },
            { name: illness, allowance: 5, deadline: null, mostBlocks: 2 },
            { name: "Moving home", allowance: 1, deadline: null },
            {
              name: "Unavoidable public duty",
              allowance: null,
              deadline: null,
            },
            {
              name: "Prenatal examination or adoption session",
              allowance: null,
              deadline: null,
            },
            { name: "Can’t reach work", allowance: 4, deadline: null },
          ],
        },
      },
    ],
    start: {
      occasions: [
        {
          id: "o1",
          typeId: "family",
          caseName: "Unavoidable public duty",
          date: "2026-09-10",
          setting: { allowance: null, deadline: null },
        },
        {
          id: "o2",
          typeId: "family",
          caseName: illness,
          date: "2026-11-02",
          setting: { allowance: 5, deadline: null, mostBlocks: 2 },
        },
        {
          id: "o3",
          typeId: "family",
          caseName: "Death of another relative",
          date: "2026-12-15",
          setting: { allowance: 3, deadline: start4 },
        },
      ],
      pieces: [
        ...holiday(),
        piece("p1", "family", "2026-09-10", "2026-09-10", "approved", "o1"),
        piece("p2", "family", "2026-11-03", "2026-11-05", "approved", "o2"),
        piece("p3", "family", "2026-12-16", "2026-12-17", "approved", "o3"),
      ],
    },
    asked: {
      occasions: [
        {
          id: "o4",
          typeId: "family",
          caseName: illness,
          date: "2026-12-23",
          setting: { allowance: 5, deadline: null, mostBlocks: 2 },
        },
      ],
      pieces: [
        piece("r1", "family", "2027-01-13", "2027-01-14", "requested", "o3"),
        piece("r2", "family", "2026-12-28", "2026-12-30", "requested", "o4"),
      ],
    },
  },
  {
    key: "gb",
    name: "Sam Whitlock",
    place: "UK: 5 days in any 12 months, and leave for a child’s death",
    calendar: calendar({ ...christmas, "2026-12-28": "Boxing Day" }),
    adjustments: [
      {
        typeId: "carers",
        date: "2026-03-02",
        amount: 1,
        reason: "Agreed for the move to a care home",
      },
    ],
    types: [
      annual(20),
      {
        id: "carers",
        name: "Carer’s leave",
        colour: 1,
        unit: "days",
        approval: true,
        counting: {
          per: "rolling",
          allowance: 5,
          months: 12,
          direction: "backward",
        },
      },
      {
        id: "bereavement",
        name: "Parental bereavement leave",
        colour: 5,
        unit: "weeks",
        approval: false,
        counting: {
          per: "occasion",
          single: {
            allowance: 14,
            deadline: { kind: "finish", weeks: 56 },
            mostBlocks: 2,
          },
        },
      },
    ],
    start: {
      occasions: [],
      pieces: [
        ...holiday(),
        piece("p1", "carers", "2026-03-09", "2026-03-11"),
        piece("p2", "carers", "2026-10-14", "2026-10-14"),
        piece("p3", "carers", "2027-02-02", "2027-02-02"),
      ],
    },
    asked: {
      occasions: [],
      pieces: [piece("r1", "carers", "2027-01-11", "2027-01-13", "requested")],
    },
  },
  {
    key: "nl",
    name: "Noor de Wit",
    place: "Netherlands: 80 hours in 12 months from the first day taken",
    calendar: calendar(christmas),
    adjustments: [],
    types: [
      annual(25),
      {
        id: "short",
        name: "Short-term care leave",
        colour: 4,
        unit: "hours",
        approval: true,
        counting: {
          per: "rolling",
          allowance: 80 * 60,
          months: 12,
          direction: "forward",
        },
      },
    ],
    start: {
      occasions: [],
      pieces: [
        ...holiday(),
        piece("p1", "short", "2026-06-08", "2026-06-11"),
        piece("p2", "short", "2027-06-14", "2027-06-18"),
      ],
    },
    asked: {
      occasions: [],
      pieces: [piece("r1", "short", "2027-05-31", "2027-06-09", "requested")],
    },
  },
];

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** An amount in words: "3 days", "16h", "1 week 3 days". */
export function text(n: number, unit: Unit): string {
  if (unit === "hours") return hoursText(n);
  if (unit === "days") return plural(n, "day");
  const weeks = Math.floor(n / 7);
  const days = n % 7;
  return [
    weeks && plural(weeks, "week"),
    (days || !weeks) && plural(days, "day"),
  ]
    .filter(Boolean)
    .join(" ");
}

export const standing = ({ state }: Piece) =>
  state === "requested" || state === "approved" || state === "recorded";
const perDay = (unit: Unit) => (unit === "hours" ? 480 : 1);

/** One counted day, and how much of it is over or late. */
export interface Day {
  date: string;
  pieceId: string;
  state: TimeOffState;
  amount: number;
  over: number;
  late: boolean;
}
export interface Totals {
  taken: number;
  booked: number;
  awaiting: number;
}

export const datesOf = (
  person: Person,
  unit: Unit,
  p: { firstDay: string; lastDay: string },
) => {
  const dates: string[] = [];
  for (
    let d = p.firstDay;
    d && d <= p.lastDay && dates.length < 400;
    d = addDays(d, 1)
  )
    if (unit === "weeks" || dayOf(person.calendar, d).kind === "working")
      dates.push(d);
  return dates;
};
const countedDays = (person: Person, type: PType, pieces: Piece[]): Day[] =>
  pieces
    .filter(standing)
    .flatMap((p) =>
      datesOf(person, type.unit, p).map((date) => ({
        date,
        pieceId: p.id,
        state: p.state,
        amount: perDay(type.unit),
        over: 0,
        late: false,
      })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
const sum = (days: Day[]) => days.reduce((n, { amount }) => n + amount, 0);
export const totals = (days: Day[]): Totals => ({
  taken: sum(days.filter((d) => d.state !== "requested" && d.date <= today)),
  booked: sum(days.filter((d) => d.state !== "requested" && d.date > today)),
  awaiting: sum(days.filter((d) => d.state === "requested")),
});

export const typeOf = (person: Person, id: string) =>
  person.types.find((t) => t.id === id)!;

export interface OccasionView {
  occasion: Occasion;
  type: PType;
  name: string;
  allowance: number | null;
  left: number | null;
  days: Day[];
  totals: Totals;
  blocks: number;
  lastDay?: string;
  /** Its Deadline has passed, so what's left has lapsed. */
  passed: boolean;
}
export function lastDayOf({
  date,
  setting,
}: Pick<Occasion, "date" | "setting">) {
  return setting.deadline && date
    ? addDays(date, setting.deadline.weeks * 7 - 1)
    : undefined;
}
export function occasionView(
  person: Person,
  state: State,
  occasion: Occasion,
): OccasionView {
  const type = typeOf(person, occasion.typeId);
  const pieces = state.pieces.filter(
    (p) => p.occasionId === occasion.id && standing(p),
  );
  const { allowance, deadline } = occasion.setting;
  const lastDay = lastDayOf(occasion);
  const days = countedDays(person, type, pieces);
  let used = 0;
  let blocks = 0;
  let before: string | undefined;
  for (const day of days) {
    used += day.amount;
    if (allowance !== null)
      day.over = Math.min(day.amount, Math.max(0, used - allowance));
    const { firstDay } = pieces.find(({ id }) => id === day.pieceId)!;
    day.late =
      lastDay !== undefined &&
      (deadline!.kind === "start" ? firstDay : day.date) > lastDay;
    if (
      !before ||
      datesOf(person, type.unit, {
        firstDay: addDays(before, 1),
        lastDay: addDays(day.date, -1),
      }).length > 0
    )
      blocks++;
    before = day.date;
  }
  return {
    occasion,
    type,
    name: occasion.caseName ?? type.name,
    allowance,
    left: allowance === null ? null : allowance - used,
    days,
    totals: totals(days),
    blocks,
    lastDay,
    passed: lastDay !== undefined && lastDay < today,
  };
}
export const occasionViews = (person: Person, state: State) =>
  state.occasions
    .map((o) => occasionView(person, state, o))
    .sort((a, b) => b.occasion.date.localeCompare(a.occasion.date));

type Rolling = Extract<Counting, { per: "rolling" }>;
export interface Period {
  start: string;
  end: string;
  days: Day[];
  left: number;
  totals: Totals;
}
export interface RollingView {
  type: PType;
  counting: Rolling;
  days: Day[];
  /** Forward: each period leave opens. */
  periods: Period[];
  /** Left, read for `date`. */
  leftOn: (date: string) => number;
  /** The amount for a day, with its Adjustments. */
  capOn: (date: string) => number;
  /** Backward: the next days on which what's left changes. */
  changes: { date: string; left: number; by: number; adjusted?: Adjustment }[];
  adjustments: { adjustment: Adjustment; until: string }[];
}
/** The first day of the backward period ending on `date`. */
const opens = (date: string, months: number) =>
  addDays(addMonths(date, -months), 1);

export function rollingView(
  person: Person,
  state: State,
  type: PType,
): RollingView {
  const counting = type.counting as Rolling;
  const { allowance, months, direction } = counting;
  const days = countedDays(
    person,
    type,
    state.pieces.filter((p) => p.typeId === type.id),
  );
  const mine = person.adjustments.filter((a) => a.typeId === type.id);
  const within = (d: string, on: string) => d <= on && d >= opens(on, months);
  const cap = (on: string) =>
    allowance +
    mine.filter((a) => within(a.date, on)).reduce((n, a) => n + a.amount, 0);
  const periods: Period[] = [];
  let leftOn: (date: string) => number;
  if (direction === "forward") {
    for (const day of days) {
      let period = periods.at(-1);
      if (!period || day.date > period.end) {
        period = {
          start: day.date,
          end: addDays(addMonths(day.date, months), -1),
          days: [],
          left: allowance,
          totals: { taken: 0, booked: 0, awaiting: 0 },
        };
        periods.push(period);
      }
      period.days.push(day);
      period.left -= day.amount;
      day.over = Math.min(day.amount, Math.max(0, -period.left));
    }
    for (const period of periods) period.totals = totals(period.days);
    leftOn = (date) =>
      periods.find(({ start, end }) => date >= start && date <= end)?.left ??
      allowance;
  } else {
    const usedOn = (on: string) => sum(days.filter((d) => within(d.date, on)));
    for (const day of days)
      day.over = Math.min(
        day.amount,
        Math.max(0, usedOn(day.date) - cap(day.date)),
      );
    // The most that day could take without it, or later leave, going over.
    leftOn = (date) =>
      Math.min(
        ...[
          date,
          ...days
            .filter((d) => d.date > date && within(date, d.date))
            .map((d) => d.date),
        ].map((on) => cap(on) - usedOn(on)),
      );
  }
  const changes: RollingView["changes"] = [];
  if (direction === "backward") {
    let was = leftOn(today);
    for (let i = 1; i <= 550; i++) {
      const date = addDays(today, i);
      const left = leftOn(date);
      if (left !== was)
        changes.push({
          date,
          left,
          by: left - was,
          adjusted: mine.find(
            (a) => within(a.date, addDays(date, -1)) && !within(a.date, date),
          ),
        });
      was = left;
    }
  }
  return {
    type,
    counting,
    days,
    periods,
    leftOn,
    capOn: cap,
    changes,
    adjustments: mine.map((adjustment) => ({
      adjustment,
      until: addDays(addMonths(adjustment.date, months), -1),
    })),
  };
}

export const yearDays = (
  person: Person,
  state: State,
  type: PType,
  year: string,
) =>
  countedDays(
    person,
    type,
    state.pieces.filter((p) => p.typeId === type.id),
  ).filter(({ date }) => date.startsWith(year));
const yearLeft = (person: Person, state: State, type: PType, year: string) =>
  (type.counting as { allowance: number }).allowance -
  sum(yearDays(person, state, type, year));

/** Dates in short, runs joined: "13 Jan", "2–4 Feb". */
export function daysText(dates: string[]) {
  const runs: [string, string][] = [];
  for (const date of dates) {
    const last = runs.at(-1);
    if (last && addDays(last[1], 1) === date) last[1] = date;
    else runs.push([date, date]);
  }
  return runs.map(([a, b]) => datesText(a, b)).join(", ");
}

export interface Effect {
  counted: number;
  type: PType;
  view?: OccasionView;
  rolling?: RollingView;
  /** What it leaves, in a sentence. */
  leaves: string;
  leftBefore: number | null;
  leftAfter: number | null;
  /** Shown in amber, never refused. */
  warnings: {
    kind: "over" | "late" | "blocks" | "others" | "same";
    text: string;
  }[];
  notes: string[];
}
/** What `asked` does, with everything else Standing as it is. */
export function effectOf(person: Person, state: State, asked: Piece): Effect {
  const type = typeOf(person, asked.typeId);
  const t = (n: number) => text(n, type.unit);
  const without = {
    ...state,
    pieces: state.pieces.filter(({ id }) => id !== asked.id),
  };
  const withIt = {
    ...state,
    pieces: [...without.pieces, { ...asked, state: "requested" as const }],
  };
  const counted = datesOf(person, type.unit, asked).length * perDay(type.unit);
  const warnings: Effect["warnings"] = [];
  const notes: string[] = [];
  const over = (days: Day[]) => days.filter((d) => d.over > 0);
  if (type.counting.per === "occasion") {
    const occasion = state.occasions.find(({ id }) => id === asked.occasionId)!;
    const before = occasionView(person, without, occasion);
    const view = occasionView(person, withIt, occasion);
    const { allowance, deadline, mostBlocks } = occasion.setting;
    if (view.left !== null && view.left < 0)
      warnings.push({
        kind: "over",
        text: `${t(-view.left)} more than the ${t(allowance!)} given for this.`,
      });
    const late = view.days.filter((d) => d.pieceId === asked.id && d.late);
    if (late.length > 0)
      warnings.push({
        kind: "late",
        text:
          deadline!.kind === "start"
            ? `Starts after ${shortDayText(view.lastDay!)}, the last day to start it.`
            : `${t(late.length * perDay(type.unit))} after ${shortDayText(view.lastDay!)}, the last day to take it.`,
      });
    if (mostBlocks && view.blocks > mostBlocks)
      warnings.push({
        kind: "blocks",
        text: `Taken in ${view.blocks} Blocks: usually up to ${mostBlocks}.`,
      });
    const twin = state.occasions.find(
      (o) =>
        o.id !== occasion.id &&
        o.typeId === occasion.typeId &&
        o.caseName === occasion.caseName &&
        o.date === occasion.date,
    );
    if (twin)
      warnings.push({
        kind: "same",
        text: "There’s already one with the same date. Is this another?",
      });
    return {
      counted,
      type,
      view,
      leftBefore: before.left,
      leftAfter: view.left,
      leaves:
        view.left === null
          ? "No fixed amount, so nothing to go over."
          : view.left < 0
            ? `Uses all ${t(allowance!)}.`
            : `Leaves ${t(view.left)} of ${t(allowance!)}.`,
      warnings,
      notes,
    };
  }
  if (type.counting.per === "leaveYear") {
    const year = asked.firstDay.slice(0, 4);
    const before = yearLeft(person, without, type, year);
    const after = before - counted;
    if (after < 0)
      warnings.push({ kind: "over", text: `${t(-after)} more than is left.` });
    return {
      counted,
      type,
      leftBefore: before,
      leftAfter: after,
      leaves: `Leaves ${t(Math.max(0, after))} of ${t(type.counting.allowance)} in ${year}.`,
      warnings,
      notes,
    };
  }
  const before = rollingView(person, without, type);
  const rolling = rollingView(person, withIt, type);
  const { months, direction } = type.counting;
  const own = over(rolling.days).filter((d) => d.pieceId === asked.id);
  if (own.length > 0)
    warnings.push({
      kind: "over",
      text: `${daysText(own.map((d) => d.date))} ${own.length === 1 ? "goes" : "go"} over the ${t(rolling.capOn(own[0]!.date))} given in ${direction === "backward" ? "any " : ""}${months} months.`,
    });
  const already = new Set(over(before.days).map((d) => d.date));
  for (const other of without.pieces) {
    const pushed = over(rolling.days).filter(
      (d) => d.pieceId === other.id && !already.has(d.date),
    );
    if (pushed.length > 0)
      warnings.push({
        kind: "others",
        text: `Puts leave already ${other.state === "requested" ? "Requested" : "Approved"} over too: ${daysText(pushed.map((d) => d.date))}.`,
      });
  }
  const leftBefore = before.leftOn(asked.firstDay);
  const leftAfter = rolling.leftOn(asked.firstDay);
  if (direction === "forward") {
    const spanned = rolling.periods.filter((p) =>
      p.days.some((d) => d.pieceId === asked.id),
    );
    for (const p of spanned)
      notes.push(
        `${t(sum(p.days.filter((d) => d.pieceId === asked.id)))} in the 12 months ${shortDayText(p.start)} – ${shortDayText(p.end)}, leaving ${t(Math.max(0, p.left))}.`,
      );
    for (const p of spanned) {
      const first = p.days[0]!;
      const moved = before.periods.find(
        (q) => q.start !== p.start && q.start > p.start && q.start <= p.end,
      );
      if (first.pieceId === asked.id)
        notes.push(
          `Starts a new 12 months on ${shortDayText(p.start)}${moved ? `, not ${shortDayText(moved.start)}` : ""}.`,
        );
    }
  }
  return {
    counted,
    type,
    rolling,
    leftBefore,
    leftAfter,
    leaves:
      direction === "forward"
        ? (notes.shift() ?? "")
        : `On ${shortDayText(asked.firstDay)}, ${t(Math.max(0, leftBefore))} could be taken.`,
    warnings,
    notes,
  };
}
