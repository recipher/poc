/**
 * PROTOTYPE, throwaway (#803): an Arrival's Leave in memory, and the sums
 * the screens say: the Window, what's left, Blocks, and what a request does.
 */
import {
  addDays,
  dayNumber,
  isoFrom,
  isoOf,
  partsOf,
  shortDayText,
} from "../../lib/days";
import type { TimeOffState } from "../../lib/time-off";
import { dayOf, type WorkingCalendar } from "../../lib/working-days";

export interface ArrivalType {
  id: string;
  name: string;
  colour: number;
  unit: "weeks" | "days";
  /** In weeks or Working days; `null` is no limit but the Window. */
  allowance: number | null;
  allowanceMany?: number;
  opensWeeks: number;
  closes: { n: number; unit: "weeks" | "years" };
  mostBlocks?: number;
}
export interface Arrival {
  id: string;
  kind: "birth" | "placement";
  children: number;
  expected: string;
  actual?: string;
}
export interface Leave {
  id: string;
  typeId: string;
  arrivalId: string;
  firstDay: string;
  lastDay: string;
  state: TimeOffState;
}
export interface Scene {
  key: string;
  name: string;
  hint: string;
  today: string;
  arrivals: Arrival[];
  leave: Leave[];
}

export const worker = "Robin Hale";
export const arrivalTypes: ArrivalType[] = [
  {
    id: "maternity",
    name: "Maternity leave",
    colour: 2,
    unit: "weeks",
    allowance: 52,
    opensWeeks: 11,
    closes: { n: 1, unit: "years" },
    mostBlocks: 1,
  },
  {
    id: "paternity",
    name: "Paternity leave",
    colour: 1,
    unit: "weeks",
    allowance: 2,
    opensWeeks: 0,
    closes: { n: 52, unit: "weeks" },
    mostBlocks: 2,
  },
  {
    id: "parental",
    name: "Parental leave",
    colour: 4,
    unit: "days",
    allowance: 60,
    allowanceMany: 90,
    opensWeeks: 0,
    closes: { n: 8, unit: "years" },
  },
];
export const typeOf = (id: string) => arrivalTypes.find((t) => t.id === id)!;

export const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: {
    "2026-12-25": "Christmas Day",
    "2026-12-28": "Boxing Day",
    "2027-01-01": "New Year’s Day",
    "2027-03-26": "Good Friday",
    "2027-03-29": "Easter Monday",
    "2027-05-03": "Early May bank holiday",
    "2027-05-31": "Spring bank holiday",
    "2027-08-30": "Summer bank holiday",
    "2027-12-27": "Christmas Day",
    "2027-12-28": "Boxing Day",
  },
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

export const standing = (l: Leave) =>
  l.state === "requested" || l.state === "approved" || l.state === "recorded";
export const dateOf = (a: Arrival) => a.actual ?? a.expected;
/** Whether it's shown: some of its Time off still stands. */
export const shown = (a: Arrival, leave: readonly Leave[]) =>
  leave.some((l) => l.arrivalId === a.id && standing(l));

const childrenText = (n: number) =>
  n === 1 ? "" : n === 2 ? " of twins" : ` of ${n} children`;
/** "Birth of twins, due 10 Mar 2027". */
export const arrivalText = (a: Arrival) =>
  `${a.kind === "birth" ? "Birth" : "Placement"}${childrenText(a.children)}, ${
    a.actual
      ? shortDayText(a.actual)
      : `${a.kind === "birth" ? "due" : "expected"} ${shortDayText(a.expected)}`
  }`;

export function windowOf(a: Arrival, t: ArrivalType) {
  const date = dateOf(a);
  const opens = addDays(date, -7 * t.opensWeeks);
  const { year, month, day } = partsOf(date);
  const closes =
    t.closes.unit === "weeks"
      ? addDays(date, 7 * t.closes.n - 1)
      : addDays(isoFrom(year + t.closes.n, month, day), -1);
  return { opens, closes };
}

export const spanDays = (from: string, to: string) =>
  to < from ? 0 : dayNumber(to) - dayNumber(from) + 1;

/** What a run counts in the Type's unit: calendar days, or Working days. */
export function countOf(t: ArrivalType, from: string, to: string) {
  if (t.unit === "weeks") return spanDays(from, to);
  let n = 0;
  for (let d = dayNumber(from); d <= dayNumber(to); d++)
    if (dayOf(calendar, isoOf(d)).kind === "working") n++;
  return n;
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** A count in words: "1 week 5 days", or "12 days". */
export function amountText(t: ArrivalType, count: number) {
  const n = Math.abs(count);
  if (t.unit === "days") return plural(n, "day");
  const weeks = Math.floor(n / 7);
  const days = n % 7;
  if (weeks === 0) return plural(days, "day");
  return days === 0
    ? plural(weeks, "week")
    : `${plural(weeks, "week")} ${plural(days, "day")}`;
}
export function allowanceOf(a: Arrival, t: ArrivalType) {
  const n =
    a.children > 1 && t.allowanceMany !== undefined
      ? t.allowanceMany
      : t.allowance;
  return n === null ? null : t.unit === "weeks" ? n * 7 : n;
}

export function blocksOf(
  leave: readonly { firstDay: string; lastDay: string }[],
) {
  const blocks: { firstDay: string; lastDay: string }[] = [];
  for (const l of [...leave].sort((x, y) =>
    x.firstDay < y.firstDay ? -1 : 1,
  )) {
    const last = blocks.at(-1);
    const gap =
      last &&
      countOf(
        { unit: "days" } as ArrivalType,
        addDays(last.lastDay, 1),
        addDays(l.firstDay, -1),
      );
    if (last && gap === 0) last.lastDay = l.lastDay;
    else blocks.push({ firstDay: l.firstDay, lastDay: l.lastDay });
  }
  return blocks;
}

export function standingOf(
  a: Arrival,
  t: ArrivalType,
  leave: readonly Leave[],
) {
  return leave.filter(
    (l) => l.arrivalId === a.id && l.typeId === t.id && standing(l),
  );
}

/** What's left of a Type for an Arrival, split as a Balance is. */
export function leftOf(
  a: Arrival,
  t: ArrivalType,
  leave: readonly Leave[],
  today: string,
) {
  let taken = 0;
  let booked = 0;
  let awaiting = 0;
  for (const l of standingOf(a, t, leave)) {
    const all = countOf(t, l.firstDay, l.lastDay);
    if (l.state === "requested") {
      awaiting += all;
      continue;
    }
    const gone =
      l.firstDay > today
        ? 0
        : countOf(t, l.firstDay, l.lastDay < today ? l.lastDay : today);
    taken += gone;
    booked += all - gone;
  }
  const allowance = allowanceOf(a, t);
  return {
    allowance,
    taken,
    booked,
    awaiting,
    left: allowance === null ? null : allowance - taken - booked - awaiting,
    window: windowOf(a, t),
    blocks: blocksOf(standingOf(a, t, leave)),
  };
}

export interface Asked {
  typeId: string;
  firstDay: string;
  lastDay: string;
}
/**
 * What asking for `asked` against `a` does, in words: what it counts, what
 * refuses it (the Window, an overlap) and what only warns (a deficit, a
 * Block too many). `whose` is "your" or "their".
 */
export function judge(
  a: Arrival,
  asked: Asked,
  leave: readonly Leave[],
  today: string,
) {
  const t = typeOf(asked.typeId);
  const { firstDay, lastDay } = asked;
  const count = countOf(t, firstDay, lastDay);
  const before = leftOf(a, t, leave, today);
  const { opens, closes } = before.window;
  const refusals: string[] = [];
  const warnings: string[] = [];
  const early = firstDay < opens;
  const late = lastDay > closes;
  if (early || late)
    refusals.push(
      `${t.name} for this arrival can be taken from ${shortDayText(opens)} to ${shortDayText(closes)}. ${
        early && late
          ? "Change both days."
          : early
            ? `Start on ${shortDayText(opens)} or later.`
            : `End on ${shortDayText(closes)} or earlier.`
      }`,
    );
  const clash = leave.find(
    (l) => standing(l) && l.firstDay <= lastDay && l.lastDay >= firstDay,
  );
  if (clash)
    refusals.push(
      `It overlaps ${typeOf(clash.typeId).name} from ${shortDayText(clash.firstDay)} to ${shortDayText(clash.lastDay)}.`,
    );
  const after = before.left === null ? null : before.left - count;
  if (after !== null && after < 0)
    warnings.push(
      `That’s ${amountText(t, after)} more than the ${amountText(t, before.allowance!)} for this arrival.`,
    );
  const blocks = blocksOf([...standingOf(a, t, leave), asked]);
  if (t.mostBlocks && blocks.length > t.mostBlocks)
    warnings.push(
      `That makes ${blocks.length} separate blocks of ${t.name}, and the Policy expects ${t.mostBlocks === 1 ? "one" : `at most ${t.mostBlocks}`}.`,
    );
  return { t, count, before, after, refusals, warnings, blocks };
}
export type Judged = ReturnType<typeof judge>;

/** Standing Leave outside its Window, in words, once the date has moved. */
export function outsideWindow(a: Arrival, leave: readonly Leave[]) {
  return leave
    .filter((l) => l.arrivalId === a.id && standing(l))
    .flatMap((l) => {
      const t = typeOf(l.typeId);
      const { opens, closes } = windowOf(a, t);
      const before = l.firstDay < opens;
      const after = l.lastDay > closes;
      if (!before && !after) return [];
      const n =
        (before
          ? spanDays(
              l.firstDay,
              l.lastDay < opens ? l.lastDay : addDays(opens, -1),
            )
          : 0) +
        (after
          ? spanDays(
              l.firstDay > closes ? l.firstDay : addDays(closes, 1),
              l.lastDay,
            )
          : 0);
      return [
        `${plural(n, "day")} of ${t.name} ${n === 1 ? "is" : "are"} ${before ? `before ${shortDayText(opens)}, when it may start` : `after ${shortDayText(closes)}, when it must end`}. ${n === 1 ? "It stays and keeps" : "They stay and keep"} counting unless someone changes the dates.`,
      ];
    });
}

export const scenes: Scene[] = [
  {
    key: "first",
    name: "Nothing yet",
    hint: "No arrival: ask for the first leave.",
    today: "2026-12-15",
    arrivals: [],
    leave: [],
  },
  {
    key: "booked",
    name: "Expecting, some booked",
    hint: "Maternity leave approved. Ask for more: a gap makes a second block; past 52 weeks is a deficit; past the window is refused.",
    today: "2027-01-12",
    arrivals: [
      { id: "a1", kind: "birth", children: 1, expected: "2027-03-10" },
    ],
    leave: [
      {
        id: "l1",
        typeId: "maternity",
        arrivalId: "a1",
        firstDay: "2027-02-15",
        lastDay: "2027-08-15",
        state: "approved",
      },
    ],
  },
  {
    key: "overdue",
    name: "Due date passed",
    hint: "No actual date yet. Put in 24 Mar: the window moves and the first days fall outside it.",
    today: "2027-03-25",
    arrivals: [
      { id: "a1", kind: "birth", children: 1, expected: "2027-03-10" },
    ],
    leave: [
      {
        id: "l1",
        typeId: "maternity",
        arrivalId: "a1",
        firstDay: "2026-12-23",
        lastDay: "2027-09-21",
        state: "approved",
      },
    ],
  },
  {
    key: "two",
    name: "Two arrivals, one waiting",
    hint: "An older child with leave left for years, and a new arrival with two requests to decide.",
    today: "2027-01-12",
    arrivals: [
      {
        id: "a0",
        kind: "placement",
        children: 2,
        expected: "2024-05-01",
        actual: "2024-05-13",
      },
      { id: "a1", kind: "birth", children: 1, expected: "2027-03-10" },
    ],
    leave: [
      {
        id: "l0",
        typeId: "paternity",
        arrivalId: "a0",
        firstDay: "2024-05-13",
        lastDay: "2024-05-26",
        state: "approved",
      },
      {
        id: "l00",
        typeId: "parental",
        arrivalId: "a0",
        firstDay: "2025-07-07",
        lastDay: "2025-08-15",
        state: "approved",
      },
      {
        id: "l1",
        typeId: "paternity",
        arrivalId: "a1",
        firstDay: "2027-03-10",
        lastDay: "2027-03-16",
        state: "requested",
      },
      {
        id: "l2",
        typeId: "parental",
        arrivalId: "a1",
        firstDay: "2027-06-07",
        lastDay: "2027-09-24",
        state: "requested",
      },
    ],
  },
  {
    key: "declined",
    name: "All declined",
    hint: "The arrival isn’t shown, but “Which arrival?” still offers it.",
    today: "2027-01-12",
    arrivals: [
      { id: "a1", kind: "birth", children: 1, expected: "2027-03-10" },
    ],
    leave: [
      {
        id: "l1",
        typeId: "maternity",
        arrivalId: "a1",
        firstDay: "2027-01-18",
        lastDay: "2028-01-16",
        state: "declined",
      },
    ],
  },
];
