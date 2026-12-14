/**
 * PROTOTYPE (#737), throwaway: stub data and in-memory state for the
 * Timesheet prototype's variants. Nothing here is persisted or real: one
 * Worker in Spain, "today" fixed at Monday 14 December 2026.
 */
import { useState } from "react";

export const today = "2026-12-14";

/** One stretch of work: a start and an end, "HH:MM", on the Worker's clock. */
export interface Stretch {
  start: string;
  end: string;
}

/** What else a day is, beside a Working day to record. */
export type DayKind =
  | { kind: "working" }
  | { kind: "nonWorking" }
  | { kind: "holiday"; name: string }
  | {
      kind: "timeOff";
      type: string;
      status: "Approved" | "Requested" | "Recorded";
      /** A Half day: the half that's off. */
      half?: "morning" | "afternoon";
    };

const holidays: Record<string, string> = {
  "2026-12-08": "Inmaculada Concepción",
  "2026-12-25": "Navidad",
  "2027-01-01": "Año Nuevo",
  "2027-01-06": "Epifanía",
  "2026-11-02": "Todos los Santos (moved)",
};

const timeOff: Record<string, Extract<DayKind, { kind: "timeOff" }>> = {
  "2026-12-04": { kind: "timeOff", type: "Annual leave", status: "Approved" },
  "2026-12-10": {
    kind: "timeOff",
    type: "Annual leave",
    status: "Approved",
    half: "afternoon",
  },
  "2026-11-18": { kind: "timeOff", type: "Sickness", status: "Recorded" },
  "2026-11-19": { kind: "timeOff", type: "Sickness", status: "Recorded" },
  "2026-12-22": { kind: "timeOff", type: "Annual leave", status: "Requested" },
  "2026-12-23": { kind: "timeOff", type: "Annual leave", status: "Requested" },
  "2026-12-24": { kind: "timeOff", type: "Annual leave", status: "Requested" },
};

// ---- dates, as "YYYY-MM-DD", in UTC so no zone shifts them ----

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const fromDate = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + n);
  return fromDate(date);
};

/** 0 Monday … 6 Sunday. */
export const weekday = (day: string) => (toDate(day).getUTCDay() + 6) % 7;

export const mondayOf = (day: string) => addDays(day, -weekday(day));

export const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(first, i));

export const monthOf = (day: string) => day.slice(0, 7);

export const daysOfMonth = (month: string) => {
  const first = `${month}-01`;
  const days: string[] = [];
  for (let day = first; monthOf(day) === month; day = addDays(day, 1))
    days.push(day);
  return days;
};

export const addMonths = (month: string, n: number) => {
  const date = toDate(`${month}-01`);
  date.setUTCMonth(date.getUTCMonth() + n);
  return fromDate(date).slice(0, 7);
};

export const dayLabel = (day: string) =>
  toDate(day).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export const monthLabel = (month: string) =>
  toDate(`${month}-01`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export function kindOf(day: string): DayKind {
  if (holidays[day]) return { kind: "holiday", name: holidays[day] };
  if (timeOff[day]) return timeOff[day];
  if (weekday(day) >= 5) return { kind: "nonWorking" };
  return { kind: "working" };
}

/** Whether a day expects a record: a Working day not wholly off. */
export const expectsRecord = (day: string) => {
  const kind = kindOf(day);
  if (kind.kind === "working") return true;
  return kind.kind === "timeOff" && kind.half !== undefined;
};

// ---- times ----

export const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export const duration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${String(m).padStart(2, "0")}m` : `${h}h`;
};

export const worked = (stretches: readonly Stretch[]) =>
  stretches.reduce(
    (sum, { start, end }) =>
      sum + Math.max(0, toMinutes(end) - toMinutes(start)),
    0,
  );

/** The breaks: the gaps between one stretch's end and the next's start. */
export const breaks = (stretches: readonly Stretch[]) => {
  const sorted = [...stretches].sort((a, b) => a.start.localeCompare(b.start));
  return sorted.slice(1).map((next, i) => ({
    from: sorted[i]!.end,
    to: next.start,
    minutes: toMinutes(next.start) - toMinutes(sorted[i]!.end),
  }));
};

/** Parses "9-13:30, 14:15-18" into stretches, or undefined if it can't. */
export function parseStretches(text: string): Stretch[] | undefined {
  const time = (part: string) => {
    const match = /^(\d{1,2})(?::?(\d{2}))?$/.exec(part.trim());
    if (!match) return undefined;
    const h = Number(match[1]);
    const m = Number(match[2] ?? 0);
    if (h > 24 || m > 59) return undefined;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };
  if (!text.trim()) return [];
  const stretches: Stretch[] = [];
  for (const piece of text.split(/[,;]/)) {
    const [a, b] = piece.split(/[-–]/);
    const start = a && time(a);
    const end = b && time(b);
    if (!start || !end || end <= start) return undefined;
    stretches.push({ start, end });
  }
  return stretches;
}

export const stretchesText = (stretches: readonly Stretch[]) =>
  stretches.map(({ start, end }) => `${start}–${end}`).join(", ");

// ---- the in-memory records ----

const usual: Stretch[] = [
  { start: "09:00", end: "13:30" },
  { start: "14:15", end: "18:00" },
];

function seed() {
  const records: Record<string, Stretch[]> = {};
  for (const day of daysFrom("2026-11-02", 42)) {
    if (day >= today) break;
    const kind = kindOf(day);
    if (kind.kind === "working") records[day] = usual;
    if (kind.kind === "timeOff" && kind.half === "afternoon")
      records[day] = [{ start: "08:30", end: "13:00" }];
  }
  // A long day, a short one, and a gap the Worker forgot.
  records["2026-12-02"] = [
    { start: "08:00", end: "13:00" },
    { start: "13:30", end: "19:45" },
  ];
  records["2026-12-03"] = [
    { start: "09:30", end: "12:00" },
    { start: "12:20", end: "15:00" },
    { start: "16:00", end: "17:30" },
  ];
  delete records["2026-12-11"];
  return records;
}

/** A change to a day already recorded: what it was, and why it changed. */
export interface Change {
  on: string;
  was: Stretch[];
  now: Stretch[];
  reason: string;
}

/** Whether changing `day` changes a record: an earlier day with one. */
export const isCorrection = (day: string, recorded: readonly Stretch[]) =>
  day < today && recorded.length > 0;

/** The prototype's whole state, and what changes it. */
export function useTimesheet() {
  const [records, setRecords] = useState<Record<string, Stretch[]>>(seed);
  const [submitted, setSubmitted] = useState<Record<string, string>>({
    "2026-11": "2026-12-01",
  });
  const [log, setLog] = useState<string[]>([]);
  const note = (line: string) =>
    setLog((lines) => [line, ...lines].slice(0, 8));

  const [history, setHistory] = useState<Record<string, Change[]>>({});

  const setDay = (day: string, stretches: Stretch[], reason = "") => {
    const was = records[day] ?? [];
    if (
      isCorrection(day, was) &&
      stretchesText(was) !== stretchesText(stretches)
    )
      setHistory((all) => ({
        ...all,
        [day]: [
          ...(all[day] ?? []),
          { on: today, was, now: stretches, reason },
        ],
      }));
    setRecords((all) => {
      const next = { ...all };
      if (stretches.length) next[day] = stretches;
      else delete next[day];
      return next;
    });
    note(`${day} ← ${stretchesText(stretches) || "(cleared)"}`);
  };

  /** Copies `from`'s stretches into `to`s that expect a record and are empty. */
  const copyInto = (from: string, to: readonly string[]) => {
    const stretches = records[from];
    if (!stretches) return;
    const into = to.filter(
      (day) => expectsRecord(day) && !records[day] && day <= today,
    );
    setRecords((all) => {
      const next = { ...all };
      for (const day of into) next[day] = stretches;
      return next;
    });
    note(
      `copied ${from} into ${into.length ? into.join(", ") : "nothing (no empty Working days)"}`,
    );
  };

  /** Copies the week from `fromMonday` into the week from `toMonday`, day by day. */
  const copyWeek = (fromMonday: string, toMonday: string) => {
    const copied: string[] = [];
    setRecords((all) => {
      const next = { ...all };
      for (let i = 0; i < 7; i++) {
        const from = addDays(fromMonday, i);
        const to = addDays(toMonday, i);
        if (all[from] && expectsRecord(to) && !all[to] && to <= today) {
          next[to] = all[from];
          copied.push(to);
        }
      }
      return next;
    });
    note(`copied week of ${fromMonday} into week of ${toMonday}`);
  };

  const submit = (month: string) => {
    setSubmitted((all) => ({ ...all, [month]: today }));
    note(`submitted ${month}`);
  };

  return {
    records,
    submitted,
    history,
    log,
    setDay,
    copyInto,
    copyWeek,
    submit,
  };
}

export type Timesheet = ReturnType<typeof useTimesheet>;
