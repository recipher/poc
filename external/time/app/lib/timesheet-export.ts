/**
 * A Timesheet export's rows and its CSV (the glossary's **Timesheet
 * export**): a copy of a Worker's record as it stands, one row per
 * Stretch and one per day Not worked or Missing, with the columns an
 * inspector reads and no other personal data. A day's minutes worked and
 * its Expected sit on the last row of its group alone, so each column
 * sums to the period's. Rows are made a Worker at a
 * time, so an Account's export is its Workers' rows one after another.
 * Pure and client-safe.
 */
import { isIsoDate, isoFrom, partsOf } from "./days.ts";
import {
  endsNextDay,
  minutesWorked,
  type Stretch,
  totalWorked,
} from "./timesheet.ts";

/** Time off on a day: its Type, the half it holds (`null` all day), and its state. */
export interface TimeOffTag {
  typeName: string;
  half: "morning" | "afternoon" | null;
  state: string;
}

/** Time off on a day as a Week sheet's row and the export say it: "Annual leave, morning off (requested)". */
export const timeOffText = ({ typeName, half, state }: TimeOffTag) =>
  `${typeName}${half ? `, ${half} off` : ""}${
    state === "requested" ? " (requested)" : ""
  }`;

/** The Worker a run of rows is of: their name, id and Account's name (`null` when Unallocated). */
export interface ExportedWorker {
  id: string;
  name: string;
  account: string | null;
}

/** A day of a Worker's Week sheet, as much as the export reads of it. */
export interface ExportedDay {
  date: string;
  stretches: readonly Stretch[];
  notWorked: boolean;
  changed: boolean;
  /** Whether it falls within their employment: none outside it is exported. */
  employed: boolean;
  timeOff: readonly TimeOffTag[];
  /** Its Expected, in minutes, `null` for none. */
  expected: number | null;
}

/** A day's status in an export. */
export type ExportStatus = "Recorded" | "Not worked" | "Missing";

/** A row of an export: a Stretch, or a day Not worked or Missing. */
export interface ExportRow {
  workerName: string;
  /** The Worker's id, which names them across the platform. */
  workerReference: string;
  /** Their Account's name, blank when Unallocated. */
  account: string;
  date: string;
  /** The Stretch's start and end, `HH:MM` on the Worker's own clock; `null` for a day with none. */
  start: string | null;
  end: string | null;
  endsNextDay: boolean | null;
  /** The Stretch's minutes, `0` Not worked, `null` Missing. */
  minutesWorked: number | null;
  /**
   * The day's minutes worked, its Stretches' added up, `0` Not worked,
   * `null` Missing: on its last row alone, `null` above it.
   */
  dayMinutesWorked: number | null;
  /** The day's Expected, on its last row alone: `null` above it, or for none. */
  expectedMinutes: number | null;
  status: ExportStatus;
  /** The day's Time off, each piece by `timeOffText`, `; ` between. */
  timeOff: string;
  changed: boolean;
}

/**
 * `worker`'s export rows from `days`, in order: one per Stretch, one for a
 * day Not worked, and one for a day among `missing`; none for a day
 * outside their employment or one that needs no record and has none.
 */
export function exportRowsOf(
  worker: ExportedWorker,
  days: readonly ExportedDay[],
  missing: ReadonlySet<string>,
): ExportRow[] {
  return days.flatMap((day): ExportRow[] => {
    if (!day.employed) return [];
    const row = {
      workerName: worker.name,
      workerReference: worker.id,
      account: worker.account ?? "",
      date: day.date,
      timeOff: day.timeOff.map(timeOffText).join("; "),
      changed: day.changed,
    };
    const none = { start: null, end: null, endsNextDay: null };
    const above = { dayMinutesWorked: null, expectedMinutes: null };
    const last = (dayMinutesWorked: number | null) => ({
      dayMinutesWorked,
      expectedMinutes: day.expected,
    });
    if (day.stretches.length > 0) {
      const lastRow = day.stretches.length - 1;
      return day.stretches.map((stretch, i) => ({
        ...row,
        start: stretch.start,
        end: stretch.end,
        endsNextDay: endsNextDay(stretch),
        minutesWorked: minutesWorked(stretch),
        ...(i === lastRow ? last(totalWorked(day.stretches)) : above),
        status: "Recorded",
      }));
    }
    if (day.notWorked) {
      return [
        { ...row, ...none, minutesWorked: 0, ...last(0), status: "Not worked" },
      ];
    }
    if (missing.has(day.date)) {
      return [
        {
          ...row,
          ...none,
          minutesWorked: null,
          ...last(null),
          status: "Missing",
        },
      ];
    }
    return [];
  });
}

const header = [
  "Worker",
  "Worker reference",
  "Account",
  "Date",
  "Start",
  "End",
  "Ends next day",
  "Minutes worked",
  "Day minutes worked",
  "Expected minutes",
  "Day status",
  "Time off",
  "Changed",
];

/**
 * A text field as CSV holds it: one a spreadsheet would run as a formula
 * starts with `'`, and one with a comma, quote or line break is quoted.
 */
function field(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const yesNo = (value: boolean) => (value ? "Yes" : "No");

const minutesText = (minutes: number | null) =>
  minutes === null ? "" : String(minutes);

/** `rows` as a CSV file (RFC 4180): a header, then a line per row, each ended CRLF. */
export function csvOf(rows: readonly ExportRow[]) {
  const lines = rows.map((row) =>
    [
      field(row.workerName),
      field(row.workerReference),
      field(row.account),
      row.date,
      row.start ?? "",
      row.end ?? "",
      row.endsNextDay === null ? "" : yesNo(row.endsNextDay),
      minutesText(row.minutesWorked),
      minutesText(row.dayMinutesWorked),
      minutesText(row.expectedMinutes),
      row.status,
      field(row.timeOff),
      yesNo(row.changed),
    ].join(","),
  );
  return [header.join(","), ...lines].map((line) => `${line}\r\n`).join("");
}

/** The calendar month before `today`'s, the export's default dates. */
export function previousMonthOf(today: string) {
  const { year, month } = partsOf(today);
  return { from: isoFrom(year, month - 1, 1), to: isoFrom(year, month, 0) };
}

/**
 * The export's dates from `search`'s `from` and `to`, To capped at
 * `today`; none when either isn't a date or From is after To.
 */
export function exportRangeOf(search: URLSearchParams, today: string) {
  const from = search.get("from") ?? "";
  const asked = search.get("to") ?? "";
  if (!isIsoDate(from) || !isIsoDate(asked)) return undefined;
  const to = asked > today ? today : asked;
  return from <= to ? { from, to } : undefined;
}
