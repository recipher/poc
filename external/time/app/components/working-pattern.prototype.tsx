/* eslint-disable -- PROTOTYPE, throwaway: never merged (#847) */
/**
 * PROTOTYPE, throwaway, on `prototype/847-working-pattern` only.
 *
 * Question (#847, map #838): where and how does an Approver set a Worker's
 * Working pattern, a cycle of one to four weeks with each day's length, in
 * force from a date, and see what adding, editing or removing one does
 * before saving (Time off recounted, each Balance before and after, Missing
 * days moved)?
 *
 * Three variants on the Worker's page in Team, tab "Working pattern",
 * `/team/:workerId/working-pattern?variant=A|B|C`:
 *   A  Timeline and dialog: the series as a list, each change a dialog with
 *      an edit step and a review step.
 *   B  Inline editor, live effect: a timeline bar to pick a pattern, its
 *      grid edited in place, the effect beside it as you type.
 *   C  Weeks ahead and a sheet: the Worker's coming weeks drawn day by day,
 *      a change made in a side sheet with presets, the effect in words.
 *
 * Everything is in memory: fake patterns, Time off, Holidays, Balances and
 * Timesheet days. Today is fixed at Wed 16 Dec 2026. Nothing is saved.
 */
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useMemo, useState } from "react";

import { PrototypeSwitcher, usePrototypeVariant } from "./prototype-switcher";

// ---------------------------------------------------------------- dates

const DAY = 86_400_000;
export const TODAY = "2026-12-16";
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) =>
  toIso(new Date(toDate(iso).getTime() + n * DAY));
/** Monday 0 to Sunday 6. */
const dow = (iso: string) => (toDate(iso).getUTCDay() + 6) % 7;
const mondayOf = (iso: string) => addDays(iso, -dow(iso));
const daysBetween = (a: string, b: string) =>
  Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY);
function eachDay(first: string, last: string) {
  const out: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}
const fmtDate = (iso: string) =>
  toDate(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const fmtDay = (iso: string) =>
  toDate(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const fmtShort = (iso: string) =>
  toDate(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const nextMonday = (iso: string) =>
  dow(iso) === 0 ? iso : addDays(mondayOf(iso), 7);

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ---------------------------------------------------------------- lengths

/** Minutes as the screens say a length: 7h30, 8h, 0. */
export function fmtLen(minutes: number) {
  if (minutes === 0) return "0";
  const sign = minutes < 0 ? "−" : "";
  const m = Math.abs(Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${sign}${h}h${r ? String(r).padStart(2, "0") : ""}`;
}

/** "7:30", "7h30", "7h", "7", "7.5" → minutes; "" → 0; null if not a length. */
function parseLength(text: string): number | null {
  const s = text.trim().toLowerCase();
  if (s === "" || s === "0" || s === "-") return 0;
  let m: RegExpMatchArray | null;
  let minutes: number;
  if ((m = s.match(/^(\d{1,2})(?:[:h](\d{1,2})?)?m?$/))) {
    minutes = Number(m[1]) * 60 + Number(m[2] ?? 0);
    if (Number(m[2] ?? 0) >= 60) return null;
  } else if ((m = s.match(/^(\d{1,2})\.(\d{1,2})$/))) {
    minutes = Math.round(Number(s) * 60);
  } else return null;
  return minutes > 24 * 60 ? null : minutes;
}

// ---------------------------------------------------------------- model

type Week = number[]; // 7 lengths in minutes, Mon to Sun
export type Pattern = { id: string; from: string; weeks: Week[] };
type Change = { when: string; who: string; what: string };
export type History = Record<string, Change[]>;

const STANDARD_DAY = 480;
const WORKING_WEEK: Week = [480, 480, 480, 480, 480, 0, 0];

const sorted = (series: Pattern[]) =>
  [...series].sort((a, b) => a.from.localeCompare(b.from));

function inForce(series: Pattern[], iso: string) {
  let found: Pattern | undefined;
  for (const p of sorted(series)) if (p.from <= iso) found = p;
  return found;
}

function nextAfter(series: Pattern[], p: Pattern) {
  return sorted(series).find((x) => x.from > p.from);
}

function weekIndex(p: Pattern, iso: string) {
  return (
    Math.floor(daysBetween(mondayOf(p.from), mondayOf(iso)) / 7) %
    p.weeks.length
  );
}

function lengthOn(series: Pattern[], iso: string) {
  const p = inForce(series, iso);
  if (!p) return WORKING_WEEK[dow(iso)];
  return p.weeks[weekIndex(p, iso)][dow(iso)];
}

const HOLIDAYS: Record<string, string> = {
  "2026-01-01": "New Year’s Day",
  "2026-04-03": "Good Friday",
  "2026-04-06": "Easter Monday",
  "2026-05-04": "Early May bank holiday",
  "2026-05-25": "Spring bank holiday",
  "2026-08-31": "Summer bank holiday",
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (substitute)",
  "2027-01-01": "New Year’s Day",
  "2027-03-26": "Good Friday",
  "2027-03-29": "Easter Monday",
};

/** A Working day's length, or 0 on a Holiday or a day not worked. */
function counted(series: Pattern[], iso: string) {
  return HOLIDAYS[iso] ? 0 : lengthOn(series, iso);
}

type Unit = "days" | "hours";
type LeaveType = {
  id: string;
  name: string;
  unit: Unit;
  /** Days, or minutes for hours. Null: no Balance. */
  allowance: number | null;
  /** Full-time week on the Policy: days, or minutes for hours. */
  fullTime: number;
};
const TYPES: LeaveType[] = [
  {
    id: "annual",
    name: "Annual leave",
    unit: "days",
    allowance: 25,
    fullTime: 5,
  },
  {
    id: "study",
    name: "Study leave",
    unit: "hours",
    allowance: 40 * 60,
    fullTime: 40 * 60,
  },
  { id: "sick", name: "Sickness", unit: "days", allowance: null, fullTime: 5 },
];
const typeOf = (id: string) => TYPES.find((t) => t.id === id)!;

type TimeOff = {
  id: string;
  typeId: string;
  first: string;
  last: string;
  state: "Approved" | "Requested" | "Recorded";
};
const TIME_OFF: TimeOff[] = [
  {
    id: "t1",
    typeId: "annual",
    first: "2026-02-16",
    last: "2026-02-20",
    state: "Approved",
  },
  {
    id: "t2",
    typeId: "annual",
    first: "2026-07-27",
    last: "2026-08-07",
    state: "Approved",
  },
  {
    id: "t3",
    typeId: "study",
    first: "2026-10-12",
    last: "2026-10-13",
    state: "Approved",
  },
  {
    id: "t4",
    typeId: "sick",
    first: "2026-11-03",
    last: "2026-11-05",
    state: "Recorded",
  },
  {
    id: "t5",
    typeId: "annual",
    first: "2026-12-21",
    last: "2027-01-01",
    state: "Approved",
  },
  {
    id: "t6",
    typeId: "annual",
    first: "2027-02-15",
    last: "2027-02-19",
    state: "Requested",
  },
  {
    id: "t7",
    typeId: "study",
    first: "2027-03-08",
    last: "2027-03-09",
    state: "Requested",
  },
];
const timeOffOn = (iso: string) =>
  TIME_OFF.find((t) => t.first <= iso && iso <= t.last);

/** What Time off counts between two dates, in its Type's unit. */
function countOf(series: Pattern[], t: TimeOff, from = t.first, to = t.last) {
  const unit = typeOf(t.typeId).unit;
  let n = 0;
  for (const d of eachDay(
    from > t.first ? from : t.first,
    to < t.last ? to : t.last,
  )) {
    const len = counted(series, d);
    if (len > 0) n += unit === "days" ? 1 : len;
  }
  return n;
}

export function fmtAmount(unit: Unit, n: number) {
  if (unit === "hours") return fmtLen(n);
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${s} ${Math.abs(n) === 1 ? "day" : "days"}`;
}

/** On average, days and minutes a week. */
function perWeek(p: Pattern | undefined) {
  const weeks = p?.weeks ?? [WORKING_WEEK];
  const days = weeks.flat().filter((m) => m > 0).length / weeks.length;
  const minutes = weeks.flat().reduce((a, b) => a + b, 0) / weeks.length;
  return { days, minutes };
}

/** An Allowance pro-rated by the patterns in force through the year (#844). */
function allowanceOf(
  series: Pattern[],
  type: LeaveType,
  year: number,
  start: string,
) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const yearDays = daysBetween(first, last) + 1;
  const cuts = [first, ...sorted(series).map((p) => p.from), start]
    .filter((d) => d > first && d <= last)
    .sort();
  const bounds = [first, ...new Set(cuts), addDays(last, 1)];
  let share = 0;
  for (let i = 0; i < bounds.length - 1; i++) {
    const from = bounds[i];
    if (from < start) continue;
    const { days, minutes } = perWeek(inForce(series, from));
    const factor = Math.min(
      1,
      (type.unit === "days" ? days : minutes) / type.fullTime,
    );
    share += (daysBetween(from, bounds[i + 1]) / yearDays) * factor;
  }
  const raw = type.allowance! * share;
  return type.unit === "days"
    ? Math.ceil(raw * 2 - 1e-9) / 2
    : Math.ceil(raw - 1e-9);
}

type Balance = {
  typeId: string;
  year: number;
  allowance: number;
  taken: number;
  left: number;
};
function balancesOf(series: Pattern[], start: string): Balance[] {
  const out: Balance[] = [];
  for (const year of [2026, 2027]) {
    for (const type of TYPES.filter((t) => t.allowance !== null)) {
      const allowance = allowanceOf(series, type, year, start);
      const taken = TIME_OFF.filter((t) => t.typeId === type.id).reduce(
        (n, t) => n + countOf(series, t, `${year}-01-01`, `${year}-12-31`),
        0,
      );
      out.push({
        typeId: type.id,
        year,
        allowance,
        taken,
        left: allowance - taken,
      });
    }
  }
  return out;
}

/** The Timesheet's recorded days: the old pattern's worked days to 11 Dec. */
const TIMESHEET_FROM = "2026-11-02";
function missingOf(series: Pattern[], recorded: Set<string>) {
  return eachDay(TIMESHEET_FROM, addDays(TODAY, -1)).filter(
    (d) => counted(series, d) > 0 && !timeOffOn(d) && !recorded.has(d),
  );
}

export type Effect = {
  from: string;
  timeOff: { t: TimeOff; before: number; after: number }[];
  balances: { before: Balance; after: Balance }[];
  noLongerMissing: string[];
  newlyMissing: string[];
};

export function effectOf(
  before: Pattern[],
  after: Pattern[],
  from: string,
  start: string,
  recorded: Set<string>,
): Effect {
  const timeOff = TIME_OFF.filter(
    (t) => t.last >= from && typeOf(t.typeId).unit,
  )
    .map((t) => ({ t, before: countOf(before, t), after: countOf(after, t) }))
    .filter((x) => x.before !== x.after);
  const b0 = balancesOf(before, start);
  const b1 = balancesOf(after, start);
  const balances = b0
    .map((b, i) => ({ before: b, after: b1[i] }))
    .filter(
      (x) =>
        x.before.allowance !== x.after.allowance ||
        x.before.taken !== x.after.taken,
    );
  const m0 = missingOf(before, recorded);
  const m1 = missingOf(after, recorded);
  return {
    from,
    timeOff,
    balances,
    noLongerMissing: m0.filter((d) => !m1.includes(d)),
    newlyMissing: m1.filter((d) => !m0.includes(d)),
  };
}

const isEmpty = (e: Effect) =>
  !e.timeOff.length &&
  !e.balances.length &&
  !e.noLongerMissing.length &&
  !e.newlyMissing.length;

// ---------------------------------------------------------------- describing a pattern

function runs(days: number[]) {
  const parts: string[] = [];
  let i = 0;
  while (i < days.length) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    parts.push(
      j - i >= 2
        ? `${DAY_NAMES[days[i]]}–${DAY_NAMES[days[j]]}`
        : days
            .slice(i, j + 1)
            .map((d) => DAY_NAMES[d])
            .join(", "),
    );
    i = j + 1;
  }
  return parts.join(", ");
}

/** "Mon–Thu, 7h30 a day" or "2-week cycle, 30h a week on average". */
export function describe(weeks: Week[]) {
  const pw = perWeek({ id: "", from: "", weeks });
  const total = `${fmtLen(pw.minutes)} a week`;
  if (weeks.length === 1) {
    const worked = weeks[0].flatMap((m, i) => (m > 0 ? [i] : []));
    const lengths = new Set(worked.map((i) => weeks[0][i]));
    if (lengths.size === 1) {
      return `${runs(worked)}, ${fmtLen([...lengths][0])} a day · ${total}`;
    }
    return `${runs(worked)} · ${total}`;
  }
  return `${weeks.length}-week cycle · ${total} on average`;
}

// ---------------------------------------------------------------- the store

export type Op =
  | { kind: "add"; pattern: Pattern }
  | { kind: "edit"; pattern: Pattern }
  | { kind: "remove"; id: string };

/** The series after a change, and the earliest date it recounts (#845). */
export function apply(
  series: Pattern[],
  op: Op,
): { series: Pattern[]; from: string } {
  if (op.kind === "add")
    return { series: [...series, op.pattern], from: op.pattern.from };
  if (op.kind === "edit") {
    const old = series.find((p) => p.id === op.pattern.id)!;
    return {
      series: series.map((p) => (p.id === op.pattern.id ? op.pattern : p)),
      from: old.from < op.pattern.from ? old.from : op.pattern.from,
    };
  }
  const old = series.find((p) => p.id === op.id)!;
  return { series: series.filter((p) => p.id !== op.id), from: old.from };
}

/** What's wrong with a pattern about to be saved, if anything. */
export function problemsOf(
  series: Pattern[],
  p: Pattern,
  start: string,
  cells?: string[][],
) {
  const problems: string[] = [];
  if (!p.from) problems.push("Choose the date it comes into force.");
  else if (p.from < start)
    problems.push(
      `It can’t come into force before their Start date, ${fmtDate(start)}.`,
    );
  if (series.some((x) => x.id !== p.id && x.from === p.from))
    problems.push(
      "They already have a Working pattern from that date: edit that one.",
    );
  if (cells?.some((w) => w.some((c) => parseLength(c) === null)))
    problems.push(
      "Give each day a length such as 7h30 or 7:30, up to 24h, or leave it empty.",
    );
  else if (p.weeks.flat().every((m) => m === 0))
    problems.push(
      "At least one day needs a length. A Worker who doesn’t work has Time off or a Leaving date.",
    );
  return problems;
}

export function useStore(start: string) {
  const first = start > "2026-03-02" ? nextMonday(start) : "2026-03-02";
  const [series, setSeries] = useState<Pattern[]>(() => [
    { id: "p1", from: first, weeks: [[450, 450, 450, 450, 0, 0, 0]] },
    {
      id: "p2",
      from: "2027-01-04",
      weeks: [
        [450, 450, 450, 450, 450, 0, 0],
        [450, 450, 450, 0, 0, 0, 0],
      ],
    },
  ]);
  const [history, setHistory] = useState<History>({
    p1: [
      {
        when: "2026-02-24",
        who: "Ana Ruiz",
        what: `Added, from ${fmtDate(first)}`,
      },
    ],
    p2: [
      { when: "2026-11-30", who: "Ana Ruiz", what: "Added, from 4 Jan 2027" },
      {
        when: "2026-12-01",
        who: "Tom Okafor",
        what: "Edited its days: week 2 was Mon–Thu",
      },
    ],
  });
  // The Timesheet as recorded under the patterns first set, to 11 Dec.
  const [recorded] = useState(
    () =>
      new Set(
        eachDay(TIMESHEET_FROM, "2026-12-11").filter(
          (d) =>
            !timeOffOn(d) &&
            counted(
              [
                {
                  id: "p1",
                  from: first,
                  weeks: [[450, 450, 450, 450, 0, 0, 0]],
                },
              ],
              d,
            ) > 0,
        ),
      ),
  );
  const commit = (op: Op) => {
    const { series: next } = apply(series, op);
    setSeries(next);
    const id = op.kind === "remove" ? op.id : op.pattern.id;
    const what =
      op.kind === "add"
        ? `Added, from ${fmtDate(op.pattern.from)}: ${describe(op.pattern.weeks)}`
        : op.kind === "edit"
          ? `Edited: from ${fmtDate(op.pattern.from)}, ${describe(op.pattern.weeks)}`
          : "Removed";
    setHistory((h) => ({
      ...h,
      [id]: [...(h[id] ?? []), { when: TODAY, who: "You", what }],
    }));
  };
  const effect = (op: Op) => {
    const { series: after, from } = apply(series, op);
    return effectOf(series, after, from, start, recorded);
  };
  return { series: sorted(series), history, commit, effect, recorded, start };
}
export type Store = ReturnType<typeof useStore>;

const newId = () => `p${Math.random().toString(36).slice(2, 8)}`;

// ---------------------------------------------------------------- shared bits

/** Each pattern's own colour, by its place in the series (A). */
const PATTERN_TONES = [
  { chip: "bg-sky-100 text-sky-900", dot: "bg-sky-500" },
  { chip: "bg-amber-100 text-amber-900", dot: "bg-amber-500" },
  { chip: "bg-emerald-100 text-emerald-900", dot: "bg-emerald-500" },
  { chip: "bg-violet-100 text-violet-900", dot: "bg-violet-500" },
  { chip: "bg-rose-100 text-rose-900", dot: "bg-rose-500" },
];
const toneOf = (series: Pattern[], p: Pattern) =>
  PATTERN_TONES[
    Math.max(
      0,
      series.findIndex((x) => x.id === p.id),
    ) % PATTERN_TONES.length
  ];

/** A pattern drawn read-only: a row per week, a column per day. */
function PatternTable({
  weeks,
  highlightWeek,
  tone = "bg-primary/10",
}: {
  weeks: Week[];
  highlightWeek?: number;
  tone?: string;
}) {
  return (
    <table className="w-fit text-sm tabular-nums">
      <thead>
        <tr className="text-xs text-muted-foreground">
          {weeks.length > 1 && <th />}
          {DAY_NAMES.map((d) => (
            <th key={d} className="w-14 px-1 pb-1 text-center font-normal">
              {d}
            </th>
          ))}
          <th className="w-16 px-1 pb-1 text-right font-normal">Week</th>
        </tr>
      </thead>
      <tbody>
        {weeks.map((w, i) => (
          <tr key={i} className={cn(highlightWeek === i && "bg-primary/5")}>
            {weeks.length > 1 && (
              <td className="pr-2 text-xs text-muted-foreground">
                Week {i + 1}
              </td>
            )}
            {w.map((m, d) => (
              <td key={d} className="px-1 py-0.5 text-center">
                <span
                  className={cn(
                    "inline-block w-12 rounded px-1 py-0.5",
                    m > 0 ? cn(tone, "font-medium") : "text-muted-foreground",
                  )}
                >
                  {m > 0 ? fmtLen(m) : "–"}
                </span>
              </td>
            ))}
            <td className="px-1 text-right text-muted-foreground">
              {fmtLen(w.reduce((a, b) => a + b, 0))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const toCells = (weeks: Week[]) =>
  weeks.map((w) => w.map((m) => (m ? fmtLen(m) : "")));
const fromCells = (cells: string[][]) =>
  cells.map((w) => w.map((c) => parseLength(c) ?? 0));

/** The grid of days to type lengths into, with 1 to 4 weeks. */
function PatternEditor({
  cells,
  onChange,
  compact,
}: {
  cells: string[][];
  onChange: (cells: string[][]) => void;
  compact?: boolean;
}) {
  const set = (wi: number, di: number, v: string) =>
    onChange(
      cells.map((w, i) => (i === wi ? w.map((c, j) => (j === di ? v : c)) : w)),
    );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Repeats every</span>
        {[1, 2, 3, 4].map((n) => (
          <Button
            key={n}
            type="button"
            size="sm"
            variant={cells.length === n ? "default" : "outline"}
            onClick={() =>
              onChange(
                n > cells.length
                  ? [
                      ...cells,
                      ...Array.from({ length: n - cells.length }, () => [
                        ...cells[cells.length - 1],
                      ]),
                    ]
                  : cells.slice(0, n),
              )
            }
          >
            {n === 1 ? "week" : `${n} weeks`}
          </Button>
        ))}
      </div>
      <table className="w-fit text-sm tabular-nums">
        <thead>
          <tr className="text-xs text-muted-foreground">
            {cells.length > 1 && <th />}
            {DAY_NAMES.map((d) => (
              <th key={d} className="px-0.5 pb-1 text-center font-normal">
                {d}
              </th>
            ))}
            <th className="px-1 pb-1 text-right font-normal">Week</th>
          </tr>
        </thead>
        <tbody>
          {cells.map((w, wi) => (
            <tr key={wi}>
              {cells.length > 1 && (
                <td className="pr-2 text-xs whitespace-nowrap text-muted-foreground">
                  Week {wi + 1}
                </td>
              )}
              {w.map((c, di) => (
                <td key={di} className="px-0.5 py-0.5">
                  <Input
                    aria-label={`Week ${wi + 1}, ${DAY_NAMES[di]}`}
                    value={c}
                    placeholder="–"
                    onChange={(e) => set(wi, di, e.target.value)}
                    className={cn(
                      "h-8 text-center tabular-nums",
                      compact ? "w-14" : "w-16",
                      parseLength(c) === null &&
                        "border-destructive ring-1 ring-destructive",
                      parseLength(c) && "bg-primary/5",
                    )}
                  />
                </td>
              ))}
              <td className="px-1 text-right text-muted-foreground">
                {fmtLen(w.reduce((a, c) => a + (parseLength(c) ?? 0), 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        Each day’s length, net of breaks: 7h30, 7:30 or 7.5. Empty is a day not
        worked. Week 1 is the week it comes into force.
      </p>
    </div>
  );
}

function Problems({ problems }: { problems: string[] }) {
  if (!problems.length) return null;
  return (
    <ul className="flex flex-col gap-1 text-sm text-destructive">
      {problems.map((p) => (
        <li key={p} className="flex gap-1.5">
          <ExclamationTriangleIcon
            aria-hidden
            className="mt-0.5 size-4 shrink-0"
          />
          {p}
        </li>
      ))}
    </ul>
  );
}

function HistoryList({ changes }: { changes: Change[] | undefined }) {
  if (!changes?.length)
    return <p className="text-sm text-muted-foreground">No changes yet.</p>;
  return (
    <ol className="flex flex-col gap-1 text-sm">
      {[...changes].reverse().map((c, i) => (
        <li key={i}>
          <span className="text-muted-foreground">
            {fmtDate(c.when)} · {c.who}:
          </span>{" "}
          {c.what}
        </li>
      ))}
    </ol>
  );
}

const typeName = (id: string) => typeOf(id).name;
const unitOf = (id: string) => typeOf(id).unit;

/** The effect as tables: Time off, Balances, Timesheet (A and B). */
function EffectTables({ effect, dense }: { effect: Effect; dense?: boolean }) {
  if (isEmpty(effect))
    return (
      <p className="text-sm text-muted-foreground">
        Nothing already counted changes: no Time off, Balance or Timesheet day
        is affected.
      </p>
    );
  return (
    <div className={cn("flex flex-col", dense ? "gap-4" : "gap-5")}>
      <p className="text-sm">
        Recounts their Time off from <strong>{fmtDate(effect.from)}</strong>
        {effect.from < TODAY && ", days gone included"}.
      </p>
      {effect.balances.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Balances</h4>
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr className="text-left">
                <th className="font-normal">Leave year</th>
                <th className="text-right font-normal">Allowance</th>
                <th className="text-right font-normal">Taken and booked</th>
                <th className="text-right font-normal">Left</th>
              </tr>
            </thead>
            <tbody>
              {effect.balances.map(({ before, after }) => {
                const u = unitOf(before.typeId);
                const cell = (a: number, b: number) =>
                  a === b ? (
                    <span className="text-muted-foreground">
                      {fmtAmount(u, b)}
                    </span>
                  ) : (
                    <>
                      <s className="text-muted-foreground">{fmtAmount(u, a)}</s>{" "}
                      → <strong>{fmtAmount(u, b)}</strong>
                    </>
                  );
                return (
                  <tr
                    key={`${before.typeId}${before.year}`}
                    className="border-t"
                  >
                    <td className="py-1">
                      {typeName(before.typeId)} {before.year}
                    </td>
                    <td className="text-right">
                      {cell(before.allowance, after.allowance)}
                    </td>
                    <td className="text-right">
                      {cell(before.taken, after.taken)}
                    </td>
                    <td
                      className={cn(
                        "text-right",
                        after.left < 0 && "text-destructive",
                      )}
                    >
                      {cell(before.left, after.left)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {effect.balances.some((b) => b.after.left < 0) && (
            <p className="flex gap-1.5 text-xs text-destructive">
              <ExclamationTriangleIcon
                aria-hidden
                className="size-4 shrink-0"
              />
              A Balance goes below nothing. Their Time off stays as it is:
              nothing is re-requested or refused.
            </p>
          )}
        </section>
      )}
      {effect.timeOff.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Time off recounted</h4>
          <ul className="flex flex-col text-sm">
            {effect.timeOff.map(({ t, before, after }) => (
              <li
                key={t.id}
                className="flex justify-between gap-4 border-t py-1 tabular-nums"
              >
                <span>
                  {typeName(t.typeId)}, {fmtShort(t.first)} to {fmtDate(t.last)}{" "}
                  <span className="text-muted-foreground">({t.state})</span>
                </span>
                <span className="whitespace-nowrap">
                  <s className="text-muted-foreground">
                    {fmtAmount(unitOf(t.typeId), before)}
                  </s>{" "}
                  → <strong>{fmtAmount(unitOf(t.typeId), after)}</strong>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(effect.newlyMissing.length > 0 ||
        effect.noLongerMissing.length > 0) && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Timesheet</h4>
          {effect.newlyMissing.length > 0 && (
            <p className="text-sm">
              {effect.newlyMissing.length}{" "}
              {effect.newlyMissing.length === 1 ? "day becomes" : "days become"}{" "}
              Missing:{" "}
              <span className="text-muted-foreground">
                {effect.newlyMissing.map(fmtDay).join(", ")}
              </span>
            </p>
          )}
          {effect.noLongerMissing.length > 0 && (
            <p className="text-sm">
              {effect.noLongerMissing.length} Missing{" "}
              {effect.noLongerMissing.length === 1 ? "day goes" : "days go"}:{" "}
              <span className="text-muted-foreground">
                {effect.noLongerMissing.map(fmtDay).join(", ")}
              </span>
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function statusOf(series: Pattern[], p: Pattern) {
  const next = nextAfter(series, p);
  if (p.from > TODAY) return "Coming";
  if (!next || next.from > TODAY) return "In force";
  return "Past";
}

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant={
        status === "In force"
          ? "default"
          : status === "Coming"
            ? "secondary"
            : "outline"
      }
    >
      {status}
    </Badge>
  );
}

type Draft = { id?: string; from: string; cells: string[][] };

function draftPattern(d: Draft): Pattern {
  return { id: d.id ?? "draft", from: d.from, weeks: fromCells(d.cells) };
}

// ================================================================ Variant A

/** A: the series as a list, a change a dialog with edit then review. */
export function VariantA({
  store,
  readOnly,
}: {
  store: Store;
  readOnly: boolean;
}) {
  const { series, history } = store;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState<"edit" | "review">("edit");
  const [removing, setRemoving] = useState<Pattern | null>(null);
  const current = inForce(series, TODAY);

  const op: Op | null = draft
    ? draft.id
      ? { kind: "edit", pattern: draftPattern(draft) }
      : { kind: "add", pattern: { ...draftPattern(draft), id: newId() } }
    : null;
  const problems = draft
    ? problemsOf(series, draftPattern(draft), store.start, draft.cells)
    : [];

  const open = (d: Draft) => {
    setDraft(d);
    setStep("edit");
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">Working pattern</h2>
          <p className="text-sm text-muted-foreground">
            {current
              ? `Today: ${describe(current.weeks)}, since ${fmtDate(current.from)}.`
              : "Today: their Country’s Working week, 8h a day."}
          </p>
        </div>
        {!readOnly && (
          <Button
            onClick={() =>
              open({
                from: nextMonday(TODAY),
                cells: toCells((current ?? { weeks: [WORKING_WEEK] }).weeks),
              })
            }
          >
            <PlusIcon aria-hidden className="size-4" /> Add a Working pattern
          </Button>
        )}
      </div>

      <ol className="flex flex-col divide-y border-y">
        {[...series].reverse().map((p) => {
          const tone = toneOf(series, p);
          const status = statusOf(series, p);
          const next = nextAfter(series, p);
          return (
            <li
              key={p.id}
              className={cn(
                "flex flex-col gap-3 py-5",
                status === "Past" && "opacity-75",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn("size-2.5 rounded-full", tone.dot)}
                  />
                  <h3 className="font-medium">
                    From {fmtDate(p.from)}
                    {next && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        to {fmtDate(addDays(next.from, -1))}
                      </span>
                    )}
                  </h3>
                  <StatusBadge status={status} />
                </div>
                {!readOnly && (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        open({
                          id: p.id,
                          from: p.from,
                          cells: toCells(p.weeks),
                        })
                      }
                    >
                      <PencilSquareIcon aria-hidden className="size-4" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRemoving(p)}
                    >
                      <TrashIcon aria-hidden className="size-4" /> Remove
                    </Button>
                  </div>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {describe(p.weeks)}
              </p>
              <PatternTable
                weeks={p.weeks}
                tone={tone.chip}
                highlightWeek={
                  status === "In force" && p.weeks.length > 1
                    ? weekIndex(p, TODAY)
                    : undefined
                }
              />
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  History
                </summary>
                <div className="pt-2">
                  <HistoryList changes={history[p.id]} />
                </div>
              </details>
            </li>
          );
        })}
        <li className="py-5 text-sm text-muted-foreground">
          {series.length ? `Before ${fmtDate(series[0].from)}: ` : ""}their
          Country’s Working week, Mon–Fri, a Standard day of 8h each.
        </li>
      </ol>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {draft?.id ? "Edit Working pattern" : "Add a Working pattern"}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                Step {step === "edit" ? 1 : 2} of 2
              </span>
            </DialogTitle>
            <DialogDescription>
              {step === "edit"
                ? "When it comes into force, and how long each day is."
                : "What it does to what’s already counted. Nothing changes until you save."}
            </DialogDescription>
          </DialogHeader>
          {draft && step === "edit" && (
            <div className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">In force from</span>
                <DatePicker
                  name="from"
                  value={draft.from}
                  min={store.start}
                  required
                  onValueChange={(from) => setDraft({ ...draft, from })}
                  className="w-56"
                />
                {draft.from && draft.from < TODAY && (
                  <span className="text-xs text-muted-foreground">
                    A date gone: Time off from then is recounted.
                  </span>
                )}
              </label>
              <PatternEditor
                cells={draft.cells}
                onChange={(cells) => setDraft({ ...draft, cells })}
              />
              <Problems problems={problems} />
            </div>
          )}
          {draft && step === "review" && op && (
            <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto">
              <div className="rounded-md bg-muted/50 p-3 text-sm">
                <p className="font-medium">
                  From {fmtDate(draft.from)}: {describe(fromCells(draft.cells))}
                </p>
              </div>
              <EffectTables effect={store.effect(op)} />
            </div>
          )}
          <DialogFooter>
            {step === "edit" ? (
              <>
                <Button variant="outline" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={problems.length > 0}
                  onClick={() => setStep("review")}
                >
                  See what it does{" "}
                  <ChevronRightIcon aria-hidden className="size-4" />
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setStep("edit")}>
                  <ChevronLeftIcon aria-hidden className="size-4" /> Back
                </Button>
                <Button
                  onClick={() => {
                    store.commit(op!);
                    setDraft(null);
                  }}
                >
                  Save
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-2xl">
          {removing && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Remove the Working pattern from {fmtDate(removing.from)}?
                </DialogTitle>
                <DialogDescription>
                  {(() => {
                    const before = sorted(series)
                      .filter((p) => p.from < removing.from)
                      .pop();
                    return before
                      ? `The one from ${fmtDate(before.from)} runs on in its place: ${describe(before.weeks)}.`
                      : "Their Country’s Working week, 8h a day, applies in its place.";
                  })()}{" "}
                  Its History is kept.
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[60vh] overflow-y-auto">
                <EffectTables
                  effect={store.effect({ kind: "remove", id: removing.id })}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setRemoving(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    store.commit({ kind: "remove", id: removing.id });
                    setRemoving(null);
                  }}
                >
                  Remove
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ================================================================ Variant B

const SEGMENT_COLOURS = [
  "bg-sky-200",
  "bg-amber-200",
  "bg-emerald-200",
  "bg-violet-200",
  "bg-rose-200",
];

/** B: a timeline bar to pick a pattern, its grid in place, the effect live beside it. */
export function VariantB({
  store,
  readOnly,
}: {
  store: Store;
  readOnly: boolean;
}) {
  const { series, history } = store;
  const [selected, setSelected] = useState<string>(
    () => inForce(series, TODAY)?.id ?? series[0]?.id ?? "working-week",
  );
  const selectedPattern = series.find((p) => p.id === selected);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  // Start editing whenever something's chosen.
  const editing: Draft | null =
    draft ??
    (selectedPattern
      ? {
          id: selectedPattern.id,
          from: selectedPattern.from,
          cells: toCells(selectedPattern.weeks),
        }
      : null);

  const dirty =
    !!draft &&
    (!draft.id ||
      draft.from !== selectedPattern?.from ||
      JSON.stringify(fromCells(draft.cells)) !==
        JSON.stringify(selectedPattern?.weeks) ||
      draft.cells.some((w) => w.some((c) => parseLength(c) === null)));
  const problems = editing
    ? problemsOf(series, draftPattern(editing), store.start, editing.cells)
    : [];
  const op: Op | null =
    draft && dirty && !problems.length
      ? draft.id
        ? { kind: "edit", pattern: draftPattern(draft) }
        : { kind: "add", pattern: { ...draftPattern(draft), id: newId() } }
      : null;
  const effect = useMemo(
    () => (op ? store.effect(op) : null),
    [JSON.stringify(op), series],
  );

  // The timeline, from Jan 2026 to the end of 2027.
  const tFirst = "2026-01-01";
  const tLast = "2027-12-31";
  const span = daysBetween(tFirst, tLast) + 1;
  const segs = [
    { id: "working-week", from: tFirst, label: "Working week, 8h" },
    ...series.map((p) => ({
      id: p.id,
      from: p.from < tFirst ? tFirst : p.from,
      label: describe(p.weeks).split(" · ")[0],
    })),
  ]
    .concat(
      draft && !draft.id && draft.from
        ? [{ id: "draft", from: draft.from, label: "New" }]
        : [],
    )
    .sort((a, b) => a.from.localeCompare(b.from));

  const startNew = () => {
    const from = nextMonday(TODAY);
    setSelected("draft");
    setDraft({
      from,
      cells: toCells(
        (inForce(series, from) ?? { weeks: [WORKING_WEEK] }).weeks,
      ),
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Working pattern</h2>
        {!readOnly && (
          <Button variant="outline" onClick={startNew}>
            <PlusIcon aria-hidden className="size-4" /> New pattern from a date
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <div className="relative flex h-12 overflow-hidden rounded-md border">
          {segs.map((s, i) => {
            const end = segs[i + 1]?.from ?? addDays(tLast, 1);
            const width = (daysBetween(s.from, end) / span) * 100;
            if (width <= 0) return null;
            const colour =
              s.id === "working-week"
                ? "bg-muted"
                : s.id === "draft"
                  ? "bg-fuchsia-200 bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,.5)_4px,rgba(255,255,255,.5)_8px)]"
                  : SEGMENT_COLOURS[
                      series.findIndex((p) => p.id === s.id) %
                        SEGMENT_COLOURS.length
                    ];
            return (
              <button
                key={s.id}
                type="button"
                style={{ width: `${width}%` }}
                onClick={() => {
                  if (s.id === "draft") return;
                  setSelected(s.id);
                  setDraft(null);
                  setPendingRemove(null);
                }}
                className={cn(
                  "flex min-w-0 flex-col items-start justify-center border-r px-2 text-left text-xs",
                  colour,
                  selected === s.id && "ring-2 ring-primary ring-inset",
                )}
                title={s.label}
              >
                <span className="truncate font-medium">{s.label}</span>
                <span className="truncate text-muted-foreground">
                  {fmtShort(s.from)}
                </span>
              </button>
            );
          })}
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-foreground"
            style={{ left: `${(daysBetween(tFirst, TODAY) / span) * 100}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Jan 2026</span>
          <span
            style={{
              marginLeft: `${(daysBetween(tFirst, TODAY) / span) * 100 - 50}%`,
            }}
          >
            Today
          </span>
          <span>Dec 2027</span>
        </div>
      </div>

      {selected === "working-week" ? (
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Before their first Working pattern they have their Country’s Working
          week, Mon–Fri, a Standard day of 8h each. It isn’t theirs to edit: add
          a pattern from an earlier date instead.
        </div>
      ) : (
        editing && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium">In force from</span>
                  {readOnly ? (
                    <span>{fmtDate(editing.from)}</span>
                  ) : (
                    <DatePicker
                      name="from"
                      value={editing.from}
                      min={store.start}
                      required
                      onValueChange={(from) => setDraft({ ...editing, from })}
                      className="w-56"
                    />
                  )}
                </label>
                {selectedPattern && (
                  <StatusBadge status={statusOf(series, selectedPattern)} />
                )}
                {!draft?.id && draft && (
                  <Badge variant="secondary">New, not saved</Badge>
                )}
              </div>
              {readOnly ? (
                <PatternTable weeks={fromCells(editing.cells)} />
              ) : (
                <PatternEditor
                  cells={editing.cells}
                  onChange={(cells) => setDraft({ ...editing, cells })}
                />
              )}
              <Problems problems={dirty ? problems : []} />
              {!readOnly && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!op}
                    onClick={() => {
                      store.commit(op!);
                      if (op!.kind === "add") setSelected(op!.pattern.id);
                      setDraft(null);
                    }}
                  >
                    Save
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!dirty}
                    onClick={() => {
                      setDraft(null);
                      if (selected === "draft")
                        setSelected(
                          inForce(series, TODAY)?.id ?? "working-week",
                        );
                    }}
                  >
                    <ArrowPathIcon aria-hidden className="size-4" /> Discard
                    changes
                  </Button>
                  {selectedPattern && !dirty && (
                    <Button
                      variant="ghost"
                      className="ml-auto text-destructive"
                      onClick={() => setPendingRemove(selectedPattern.id)}
                    >
                      <TrashIcon aria-hidden className="size-4" /> Remove…
                    </Button>
                  )}
                </div>
              )}
              {selectedPattern && (
                <section className="flex flex-col gap-2 border-t pt-4">
                  <h3 className="text-sm font-medium">History</h3>
                  <HistoryList changes={history[selectedPattern.id]} />
                </section>
              )}
            </div>
            <aside className="flex flex-col gap-3 self-start rounded-lg border bg-muted/30 p-4 lg:sticky lg:top-4">
              <h3 className="font-medium">What this does</h3>
              {pendingRemove && (
                <RemovePreview
                  store={store}
                  id={pendingRemove}
                  onCancel={() => setPendingRemove(null)}
                  onDone={() => {
                    setPendingRemove(null);
                    setSelected(
                      inForce(
                        store.series.filter((p) => p.id !== pendingRemove),
                        TODAY,
                      )?.id ?? "working-week",
                    );
                  }}
                />
              )}
              {!pendingRemove &&
                (effect ? (
                  <EffectTables effect={effect} dense />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {dirty && problems.length
                      ? "Put the problems right to see what it does."
                      : "Change its date or a day’s length, and what it does to their Time off, Balances and Timesheet shows here as you type."}
                  </p>
                ))}
            </aside>
          </div>
        )
      )}
    </div>
  );
}

function RemovePreview({
  store,
  id,
  onCancel,
  onDone,
}: {
  store: Store;
  id: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const p = store.series.find((x) => x.id === id);
  if (!p) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium">
        Removing the pattern from {fmtDate(p.from)}
      </p>
      <EffectTables effect={store.effect({ kind: "remove", id })} dense />
      <div className="flex gap-2">
        <Button
          variant="destructive"
          size="sm"
          onClick={() => {
            store.commit({ kind: "remove", id });
            onDone();
          }}
        >
          Remove it
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

// ================================================================ Variant C

const PRESETS: { name: string; weeks: Week[] }[] = [
  { name: "Full time", weeks: [[480, 480, 480, 480, 480, 0, 0]] },
  { name: "Four days", weeks: [[480, 480, 480, 480, 0, 0, 0]] },
  { name: "Three days", weeks: [[480, 480, 480, 0, 0, 0, 0]] },
  { name: "Mornings", weeks: [[240, 240, 240, 240, 240, 0, 0]] },
  {
    name: "Every other Friday off",
    weeks: [
      [450, 450, 450, 450, 450, 0, 0],
      [450, 450, 450, 450, 0, 0, 0],
    ],
  },
  { name: "Tue to Sat", weeks: [[0, 480, 480, 480, 480, 480, 0]] },
];

/** The Worker's weeks drawn day by day, around today. */
function WeeksAhead({
  series,
  draft,
  offset,
}: {
  series: Pattern[];
  draft: Pattern[] | null;
  offset: number;
}) {
  const first = addDays(mondayOf(TODAY), (offset - 3) * 7);
  const weeks = Array.from({ length: 14 }, (_, i) => addDays(first, i * 7));
  const shown = draft ?? series;
  const max = 600;
  return (
    <table className="w-full table-fixed border-separate border-spacing-1 text-xs tabular-nums">
      <thead>
        <tr className="text-muted-foreground">
          <th className="w-28 text-left font-normal">Week of</th>
          {DAY_NAMES.map((d) => (
            <th key={d} className="font-normal">
              {d}
            </th>
          ))}
          <th className="w-16 text-right font-normal">Week</th>
        </tr>
      </thead>
      <tbody>
        {weeks.map((monday) => {
          const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
          const change = sorted(shown).find(
            (p) => p.from >= monday && p.from <= days[6],
          );
          const total = days.reduce((n, d) => n + lengthOn(shown, d), 0);
          return (
            <Fragment key={monday}>
              {change && (
                <tr>
                  <td colSpan={9} className="pt-1">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-primary">
                      <span className="h-px flex-1 bg-primary" />
                      From {fmtDay(change.from)}: {describe(change.weeks)}
                      {draft &&
                        !series.some(
                          (p) =>
                            p.id === change.id &&
                            p.from === change.from &&
                            JSON.stringify(p.weeks) ===
                              JSON.stringify(change.weeks),
                        ) &&
                        " (not saved)"}
                      <span className="h-px flex-1 bg-primary" />
                    </div>
                  </td>
                </tr>
              )}
              <tr>
                <td
                  className={cn(
                    "text-muted-foreground",
                    monday === mondayOf(TODAY) &&
                      "font-semibold text-foreground",
                  )}
                >
                  {fmtShort(monday)}
                </td>
                {days.map((d) => {
                  const len = lengthOn(shown, d);
                  const was = lengthOn(series, d);
                  const hol = HOLIDAYS[d];
                  const off = timeOffOn(d);
                  return (
                    <td
                      key={d}
                      title={[
                        hol,
                        off && `${typeName(off.typeId)} (${off.state})`,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                      className={cn(
                        "h-9 rounded text-center align-middle",
                        d === TODAY && "ring-2 ring-foreground",
                        off &&
                          len > 0 &&
                          !hol &&
                          "outline-2 -outline-offset-2 outline-amber-500 outline-dashed",
                        draft && len !== was && "ring-2 ring-fuchsia-500",
                      )}
                      style={{
                        background: hol
                          ? "repeating-linear-gradient(45deg,#e5e7eb,#e5e7eb 3px,#f9fafb 3px,#f9fafb 6px)"
                          : len
                            ? `color-mix(in oklab, oklch(0.62 0.14 235) ${Math.round((len / max) * 55) + 10}%, transparent)`
                            : undefined,
                        opacity: d < TODAY ? 0.55 : 1,
                      }}
                    >
                      {hol ? (
                        "Hol"
                      ) : len ? (
                        fmtLen(len)
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                  );
                })}
                <td className="text-right text-muted-foreground">
                  {fmtLen(total)}
                </td>
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/** C: the coming weeks, drawn; a change made in a side sheet with presets. */
export function VariantC({
  store,
  readOnly,
}: {
  store: Store;
  readOnly: boolean;
}) {
  const { series, history } = store;
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState<{
    step: 1 | 2 | 3;
    draft: Draft;
    preset: string | null;
  } | null>(null);
  const [removing, setRemoving] = useState<Pattern | null>(null);

  const draftP = sheet ? draftPattern(sheet.draft) : null;
  const op: Op | null = sheet
    ? sheet.draft.id
      ? { kind: "edit", pattern: draftP! }
      : { kind: "add", pattern: { ...draftP!, id: newId() } }
    : null;
  const previewSeries = op ? apply(series, op).series : null;
  const problems =
    sheet && draftP
      ? problemsOf(series, draftP, store.start, sheet.draft.cells)
      : [];
  const dateProblems = problems.filter(
    (p) => !p.startsWith("Give") && !p.startsWith("At least"),
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Their weeks</h2>
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              aria-label="Earlier"
              onClick={() => setOffset(offset - 8)}
            >
              <ChevronLeftIcon aria-hidden className="size-4" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOffset(0)}>
              Today
            </Button>
            <Button
              size="icon"
              variant="outline"
              aria-label="Later"
              onClick={() => setOffset(offset + 8)}
            >
              <ChevronRightIcon aria-hidden className="size-4" />
            </Button>
          </div>
        </div>
        <WeeksAhead
          series={series}
          draft={sheet?.step === 3 || sheet?.step === 2 ? previewSeries : null}
          offset={offset}
        />
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>Shading: how long the day is</span>
          <span>Striped: a Holiday</span>
          <span className="text-amber-600">Dashed: Time off</span>
          {sheet && (
            <span className="text-fuchsia-600">
              Ringed: changed by the pattern you’re making
            </span>
          )}
        </p>
      </section>

      <aside className="flex flex-col gap-4">
        {!readOnly && (
          <Button
            onClick={() =>
              setSheet({
                step: 1,
                preset: null,
                draft: {
                  from: nextMonday(TODAY),
                  cells: toCells(
                    (inForce(series, TODAY) ?? { weeks: [WORKING_WEEK] }).weeks,
                  ),
                },
              })
            }
          >
            <CalendarDaysIcon aria-hidden className="size-4" /> Change their
            Working pattern
          </Button>
        )}
        <h3 className="text-sm font-medium">Working patterns</h3>
        <ol className="flex flex-col gap-2">
          {[...series].reverse().map((p) => (
            <li
              key={p.id}
              className="flex flex-col gap-1 rounded-md border p-3 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">From {fmtDate(p.from)}</span>
                <StatusBadge status={statusOf(series, p)} />
              </div>
              <span className="text-muted-foreground">{describe(p.weeks)}</span>
              {!readOnly && (
                <div className="flex gap-1 pt-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setSheet({
                        step: 2,
                        preset: "Custom",
                        draft: {
                          id: p.id,
                          from: p.from,
                          cells: toCells(p.weeks),
                        },
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRemoving(p)}
                  >
                    Remove
                  </Button>
                </div>
              )}
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">
                  History
                </summary>
                <div className="pt-1 text-xs">
                  <HistoryList changes={history[p.id]} />
                </div>
              </details>
            </li>
          ))}
          <li className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            Before then: Working week, Mon–Fri, 8h a day
          </li>
        </ol>
      </aside>

      <Sheet open={!!sheet} onOpenChange={(o) => !o && setSheet(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
          {sheet && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {sheet.draft.id
                    ? "Edit their Working pattern"
                    : "Change their Working pattern"}
                </SheetTitle>
                <SheetDescription>
                  {
                    [
                      "From when?",
                      "Which days, and how long?",
                      "Check what it does",
                    ][sheet.step - 1]
                  }{" "}
                  · step {sheet.step} of 3
                </SheetDescription>
              </SheetHeader>
              <div className="flex min-w-0 flex-col gap-4 px-6">
                {sheet.step === 1 && (
                  <>
                    <DatePicker
                      name="from"
                      value={sheet.draft.from}
                      min={store.start}
                      required
                      onValueChange={(from) =>
                        setSheet({ ...sheet, draft: { ...sheet.draft, from } })
                      }
                      className="w-56"
                    />
                    <div className="flex flex-wrap gap-2 text-sm">
                      {[
                        ["Next Monday", nextMonday(TODAY)],
                        ["1 Jan 2027", "2027-01-01"],
                        ["Their first day", store.start],
                      ].map(([label, d]) => (
                        <Button
                          key={label}
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setSheet({
                              ...sheet,
                              draft: { ...sheet.draft, from: d },
                            })
                          }
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                    {sheet.draft.from && sheet.draft.from < TODAY && (
                      <p className="text-sm text-muted-foreground">
                        That date is gone: Time off and Timesheet days from then
                        are recounted.
                      </p>
                    )}
                    <Problems problems={dateProblems} />
                  </>
                )}
                {sheet.step === 2 && (
                  <>
                    {!sheet.draft.id && (
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          ...PRESETS,
                          {
                            name: "Custom",
                            weeks: fromCells(sheet.draft.cells),
                          },
                        ].map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            onClick={() =>
                              setSheet({
                                ...sheet,
                                preset: p.name,
                                draft: {
                                  ...sheet.draft,
                                  cells: toCells(p.weeks),
                                },
                              })
                            }
                            className={cn(
                              "flex flex-col items-start gap-0.5 rounded-md border p-3 text-left text-sm hover:bg-muted",
                              sheet.preset === p.name &&
                                "border-primary ring-1 ring-primary",
                            )}
                          >
                            <span className="font-medium">{p.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {describe(p.weeks)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {sheet.preset && (
                      <PatternEditor
                        compact
                        cells={sheet.draft.cells}
                        onChange={(cells) =>
                          setSheet({
                            ...sheet,
                            preset: "Custom",
                            draft: { ...sheet.draft, cells },
                          })
                        }
                      />
                    )}
                    <Problems
                      problems={
                        sheet.preset
                          ? problems.filter((p) => !dateProblems.includes(p))
                          : []
                      }
                    />
                  </>
                )}
                {sheet.step === 3 && op && (
                  <EffectInWords effect={store.effect(op)} pattern={draftP!} />
                )}
              </div>
              <SheetFooter className="mb-14 flex-row justify-between">
                <Button
                  variant="outline"
                  onClick={() =>
                    sheet.step === 1
                      ? setSheet(null)
                      : setSheet({ ...sheet, step: (sheet.step - 1) as 1 | 2 })
                  }
                >
                  {sheet.step === 1 ? "Cancel" : "Back"}
                </Button>
                {sheet.step < 3 ? (
                  <Button
                    disabled={
                      sheet.step === 1
                        ? dateProblems.length > 0
                        : !sheet.preset || problems.length > 0
                    }
                    onClick={() =>
                      setSheet({ ...sheet, step: (sheet.step + 1) as 2 | 3 })
                    }
                  >
                    Next
                  </Button>
                ) : (
                  <Button
                    onClick={() => {
                      store.commit(op!);
                      setSheet(null);
                    }}
                  >
                    Save
                  </Button>
                )}
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
          {removing && (
            <>
              <SheetHeader>
                <SheetTitle>
                  Remove the pattern from {fmtDate(removing.from)}?
                </SheetTitle>
                <SheetDescription>Its History is kept.</SheetDescription>
              </SheetHeader>
              <div className="min-w-0 px-6">
                <EffectInWords
                  effect={store.effect({ kind: "remove", id: removing.id })}
                  removed={removing}
                  series={series}
                />
              </div>
              <SheetFooter className="mb-14 flex-row justify-between">
                <Button variant="outline" onClick={() => setRemoving(null)}>
                  Keep it
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    store.commit({ kind: "remove", id: removing.id });
                    setRemoving(null);
                  }}
                >
                  Remove
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** C's effect: sentences, one per thing that moves. */
function EffectInWords({
  effect,
  pattern,
  removed,
  series,
}: {
  effect: Effect;
  pattern?: Pattern;
  removed?: Pattern;
  series?: Pattern[];
}) {
  const before =
    removed && series
      ? sorted(series)
          .filter((p) => p.from < removed.from)
          .pop()
      : undefined;
  const lines: React.ReactNode[] = [];
  for (const { before: b, after: a } of effect.balances) {
    const u = unitOf(b.typeId);
    const parts: string[] = [];
    if (b.allowance !== a.allowance)
      parts.push(
        `the Allowance goes from ${fmtAmount(u, b.allowance)} to ${fmtAmount(u, a.allowance)}`,
      );
    if (b.taken !== a.taken)
      parts.push(
        `taken and booked from ${fmtAmount(u, b.taken)} to ${fmtAmount(u, a.taken)}`,
      );
    lines.push(
      <>
        <strong>
          {typeName(b.typeId)} {b.year}
        </strong>
        : {parts.join(", and ")}, leaving{" "}
        <strong className={cn(a.left < 0 && "text-destructive")}>
          {fmtAmount(u, a.left)}
        </strong>{" "}
        (was {fmtAmount(u, b.left)}).
      </>,
    );
  }
  for (const { t, before: b, after: a } of effect.timeOff) {
    const u = unitOf(t.typeId);
    lines.push(
      <>
        Their {typeName(t.typeId)} {fmtShort(t.first)} to {fmtShort(t.last)} (
        {t.state.toLowerCase()}) {a > b ? "rises" : "falls"} from{" "}
        {fmtAmount(u, b)} to <strong>{fmtAmount(u, a)}</strong>.
      </>,
    );
  }
  if (effect.newlyMissing.length)
    lines.push(
      <>
        On their Timesheet, {effect.newlyMissing.map(fmtDay).join(", ")}{" "}
        {effect.newlyMissing.length === 1 ? "becomes" : "become"}{" "}
        <strong>Missing</strong>.
      </>,
    );
  if (effect.noLongerMissing.length)
    lines.push(
      <>
        On their Timesheet, {effect.noLongerMissing.map(fmtDay).join(", ")}{" "}
        {effect.noLongerMissing.length === 1 ? "is" : "are"} no longer Missing.
      </>,
    );
  return (
    <div className="flex flex-col gap-4 text-sm">
      {pattern && (
        <div className="flex flex-col gap-2 rounded-md bg-muted/50 p-3">
          <p className="font-medium">
            From {fmtDate(pattern.from)}: {describe(pattern.weeks)}
          </p>
          <PatternTable weeks={pattern.weeks} />
        </div>
      )}
      {removed && (
        <p>
          {before
            ? `The pattern from ${fmtDate(before.from)} runs on in its place: ${describe(before.weeks)}.`
            : "Their Country’s Working week, 8h a day, applies in its place."}
        </p>
      )}
      {lines.length === 0 ? (
        <p className="text-muted-foreground">
          Nothing already counted changes.
        </p>
      ) : (
        <>
          <p>
            Saving recounts their Time off from {fmtDate(effect.from)}
            {effect.from < TODAY ? ", days gone included" : ""}:
          </p>
          <ul className="flex list-disc flex-col gap-2 pl-5">
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Nothing is re-requested or refused: Time off keeps its state, only
            what it counts changes.
          </p>
        </>
      )}
    </div>
  );
}

// ================================================================ the tab

const VARIANTS = [
  { key: "A", name: "Timeline and dialog" },
  { key: "B", name: "Inline editor, live effect" },
  { key: "C", name: "Weeks ahead and a sheet" },
] as const;

/** The tab's content, its variant from `?variant=`, with the switcher. */
export function WorkingPatternTab({
  name,
  start,
  archived,
}: {
  name: string;
  start: string;
  archived: boolean;
}) {
  const store = useStore(start);
  const variant = usePrototypeVariant(VARIANTS.map((v) => v.key));
  return (
    <>
      {archived && (
        <p className="text-sm text-muted-foreground">
          {name} is Archived: nobody may change their Working pattern.
        </p>
      )}
      {variant === "A" && <VariantA store={store} readOnly={archived} />}
      {variant === "B" && <VariantB store={store} readOnly={archived} />}
      {variant === "C" && <VariantC store={store} readOnly={archived} />}
      <div className="h-16" />
      <PrototypeSwitcher variants={VARIANTS} />
    </>
  );
}
