 
/**
 * PROTOTYPE (#850), throwaway, never merged: three ways a Timesheet shows
 * each day's expected length beside what was worked, "worked of expected",
 * with no difference, colour or balance (#846), on the Week sheet, a Month
 * and the Timesheet export. Team's Worker Timesheet is the same Week sheet.
 *
 * Maya's Working pattern: Mon 8h, Tue 8h, Wed 4h, Thu 8h, Fri 0.
 * A: "of" in the Total column. B: an Expected column of its own.
 * C: expected under the day's name, the totals in a line above the table.
 */
import { cn } from "@poc/ui/lib/utils";

import { addDays, weekdayShortText } from "../lib/days";
import {
  breaksOf,
  durationText,
  type Stretch,
  stretchText,
  totalWorked,
} from "../lib/timesheet";

export type Page = "week" | "month" | "export";
export type Variant = "A" | "B" | "C";

const today = "2026-12-16";
const pattern = [8 * 60, 8 * 60, 4 * 60, 8 * 60, 0, 0, 0]; // Mon..Sun

type Tag = { text: string; half?: "morning" | "afternoon" | "all" };
type Day = {
  date: string;
  stretches: Stretch[];
  notWorked: boolean;
  kind: "working" | "off" | "holiday" | "closure";
  tags: Tag[];
  /** Minutes expected after the calendar and Time off; null = blank. */
  expected: number | null;
  missing: boolean;
};

const weekday = (iso: string) =>
  (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

const holidays: Record<string, string> = {
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (substitute)",
};
const closures: Record<string, string> = { "2026-12-24": "Office closed" };
const timeOff: Record<string, Tag> = {
  "2026-12-08": { text: "Annual leave, morning off", half: "morning" },
  "2026-12-29": { text: "Annual leave (requested)", half: "all" },
  "2026-12-30": { text: "Annual leave (requested)", half: "all" },
};
const recorded: Record<string, Stretch[] | "notWorked"> = {
  "2026-12-01": [
    { start: "08:45", end: "12:30" },
    { start: "13:15", end: "17:20" },
  ],
  "2026-12-02": [{ start: "09:00", end: "13:00" }],
  "2026-12-03": [
    { start: "09:00", end: "12:30" },
    { start: "13:00", end: "17:30" },
  ],
  "2026-12-07": [
    { start: "08:30", end: "12:30" },
    { start: "13:00", end: "16:40" },
  ],
  "2026-12-08": [{ start: "13:00", end: "17:15" }],
  "2026-12-09": [{ start: "09:00", end: "13:00" }],
  "2026-12-11": [{ start: "10:00", end: "12:00" }],
  "2026-12-14": "notWorked",
  "2026-12-15": [
    { start: "09:00", end: "12:30" },
    { start: "13:00", end: "17:45" },
  ],
};

function dayOf(date: string): Day {
  const record = recorded[date];
  const stretches = Array.isArray(record) ? record : [];
  const notWorked = record === "notWorked";
  const length = pattern[weekday(date)];
  const tags: Tag[] = [];
  let kind: Day["kind"] = length > 0 ? "working" : "off";
  if (holidays[date]) {
    kind = "holiday";
    tags.push({ text: holidays[date] });
  } else if (closures[date]) {
    kind = "closure";
    tags.push({ text: closures[date] });
  }
  const off = timeOff[date];
  if (off) tags.push(off);
  let expected: number | null = kind === "working" ? length : null;
  if (expected !== null && off?.half === "all") expected = null;
  if (expected !== null && off?.half === "morning")
    expected = Math.floor(expected / 2);
  if (expected !== null && off?.half === "afternoon")
    expected = Math.ceil(expected / 2);
  const missing =
    expected !== null && date < today && stretches.length === 0 && !notWorked;
  return { date, stretches, notWorked, kind, tags, expected, missing };
}

const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => dayOf(addDays(first, i)));

const worked = (day: Day) =>
  day.stretches.length > 0
    ? totalWorked(day.stretches)
    : day.notWorked
      ? 0
      : null;

const totals = (days: Day[]) => ({
  worked: days.reduce((sum, day) => sum + (worked(day) ?? 0), 0),
  expected: days.reduce((sum, day) => sum + (day.expected ?? 0), 0),
});

/* ------------------------------------------------------------------ */
/* Shared pieces of the real Week sheet                                */
/* ------------------------------------------------------------------ */

function Tags({ day }: { day: Day }) {
  return day.tags.map((tag) => (
    <span
      key={tag.text}
      className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
    >
      {tag.text}
    </span>
  ));
}

function Record({ day }: { day: Day }) {
  const breaks = breaksOf(day.stretches);
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-2">
      {day.stretches.map((stretch, i) => (
        <span key={stretch.start} className="contents">
          <span className="tabular-nums">{stretchText(stretch)}</span>
          {i < breaks.length && (
            <span className="text-xs text-muted-foreground">
              {breaks[i] === "overlaps"
                ? "overlaps"
                : `${durationText(breaks[i] as number)} break`}
            </span>
          )}
        </span>
      ))}
      {day.notWorked && <span>Not worked</span>}
      <Tags day={day} />
    </div>
  );
}

function Header({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-2">
      <h2 className="text-base font-medium">{title}</h2>
      <span className="ml-2 flex rounded-md border p-0.5 text-sm">
        <span className="rounded-sm bg-accent px-3 py-1 font-medium">
          {title.includes("Dec 2026") ? "Month" : "Week"}
        </span>
      </span>
    </div>
  );
}

const rowClass = (day: Day) =>
  cn(
    "border-t align-middle",
    day.kind !== "working" && "bg-muted/50 text-muted-foreground",
    day.date === today && "outline outline-1 outline-primary/40",
  );

/* ------------------------------------------------------------------ */
/* A: "7h 30m of 8h" in the Total column                               */
/* ------------------------------------------------------------------ */

function ofText(workedMinutes: number | null, expected: number | null) {
  if (expected === null)
    return workedMinutes === null ? "" : durationText(workedMinutes);
  return `${workedMinutes === null ? "–" : durationText(workedMinutes)} of ${durationText(expected)}`;
}

function SheetA({ days, title }: { days: Day[]; title: string }) {
  const t = totals(days);
  return (
    <section className="flex flex-col gap-3">
      <Header title={title} />
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="w-28 py-2 font-medium">Day</th>
            <th className="py-2 font-medium">Worked</th>
            <th className="w-32 py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date} className={rowClass(day)}>
              <th className="py-2 text-left font-medium">
                {weekdayShortText(day.date)}
              </th>
              <td className="py-2">
                <Record day={day} />
              </td>
              <td className="py-2 text-right tabular-nums">
                {worked(day) === null && day.expected !== null ? (
                  <span className="text-muted-foreground">
                    {ofText(null, day.expected)}
                  </span>
                ) : (
                  ofText(worked(day), day.expected)
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t">
            <th className="py-2 text-left font-medium">Total</th>
            <td />
            <td className="py-2 text-right font-medium tabular-nums">
              {ofText(t.worked, t.expected)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* B: an Expected column beside the Total                              */
/* ------------------------------------------------------------------ */

function SheetB({ days, title }: { days: Day[]; title: string }) {
  const t = totals(days);
  return (
    <section className="flex flex-col gap-3">
      <Header title={title} />
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="w-28 py-2 font-medium">Day</th>
            <th className="py-2 font-medium">Worked</th>
            <th className="w-20 py-2 text-right font-medium">Total</th>
            <th className="w-24 py-2 text-right font-medium">Expected</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date} className={rowClass(day)}>
              <th className="py-2 text-left font-medium">
                {weekdayShortText(day.date)}
              </th>
              <td className="py-2">
                <Record day={day} />
              </td>
              <td className="py-2 text-right tabular-nums">
                {worked(day) !== null && durationText(worked(day)!)}
              </td>
              <td className="py-2 text-right text-muted-foreground tabular-nums">
                {day.expected !== null && durationText(day.expected)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t">
            <th className="py-2 text-left font-medium">Total</th>
            <td />
            <td className="py-2 text-right font-medium tabular-nums">
              {durationText(t.worked)}
            </td>
            <td className="py-2 text-right font-medium text-muted-foreground tabular-nums">
              {durationText(t.expected)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* C: expected under the day's name, totals in a line above the table  */
/* ------------------------------------------------------------------ */

function SheetC({ days, title }: { days: Day[]; title: string }) {
  const t = totals(days);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Header title={title} />
        <p className="text-sm">
          <span className="text-2xl font-semibold tabular-nums">
            {durationText(t.worked)}
          </span>
          <span className="text-muted-foreground">
            {" "}
            worked of {durationText(t.expected)} expected
          </span>
        </p>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="w-32 py-2 font-medium">Day</th>
            <th className="py-2 font-medium">Worked</th>
            <th className="w-20 py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date} className={rowClass(day)}>
              <th className="py-2 text-left">
                <span className="block font-medium">
                  {weekdayShortText(day.date)}
                </span>
                <span className="block text-xs font-normal text-muted-foreground tabular-nums">
                  {day.expected !== null
                    ? `${durationText(day.expected)} expected`
                    : " "}
                </span>
              </th>
              <td className="py-2">
                <Record day={day} />
              </td>
              <td className="py-2 text-right tabular-nums">
                {worked(day) !== null && durationText(worked(day)!)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* The export: where Expected sits when a day has several Stretches    */
/* ------------------------------------------------------------------ */

function ExportPreview({ variant }: { variant: Variant }) {
  const days = daysFrom("2026-12-07", 7);
  const header = [
    "Date",
    "Start",
    "End",
    "Minutes worked",
    ...(variant === "C" ? ["Day minutes worked"] : []),
    "Expected minutes",
    "Day status",
    "Time off",
  ];
  const rows: string[][] = [];
  for (const day of days) {
    const off = day.tags
      .filter((tag) => tag.half)
      .map((tag) => tag.text)
      .join("; ");
    const status = day.stretches.length
      ? "Recorded"
      : day.notWorked
        ? "Not worked"
        : "Missing";
    const exp = day.expected === null ? "" : String(day.expected);
    const pieces: [string, string, string][] = day.stretches.length
      ? day.stretches.map((s) => [s.start, s.end, String(totalWorked([s]))])
      : day.notWorked
        ? [["", "", "0"]]
        : day.missing
          ? [["", "", ""]]
          : [];
    pieces.forEach(([start, end, minutes], i) => {
      const first = i === 0;
      rows.push([
        day.date,
        start,
        end,
        minutes,
        ...(variant === "C" ? [first ? String(worked(day) ?? "") : ""] : []),
        variant === "A" || first ? exp : "",
        status,
        off,
      ]);
    });
  }
  const note = {
    A: "Expected minutes repeated on each of a day's rows: summing the column double-counts a day with two Stretches.",
    B: "Expected minutes on a day's first row only: the column sums to the period's expected.",
    C: "A day's worked and expected minutes both on its first row, beside each Stretch's own minutes.",
  }[variant];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-medium">
        Timesheet export, 7–13 Dec (Worker, Worker reference, Account, Ends next
        day and Changed left out)
      </h2>
      <p className="text-sm text-muted-foreground">{note}</p>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full font-mono text-xs">
          <thead className="bg-muted">
            <tr>
              {header.map((h) => (
                <th
                  key={h}
                  className={cn(
                    "px-2 py-1.5 text-left font-medium",
                    h.includes("xpected") || h.startsWith("Day minutes")
                      ? "bg-fuchsia-100 dark:bg-fuchsia-950"
                      : "",
                  )}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t">
                {row.map((cell, j) => (
                  <td key={j} className="px-2 py-1">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Fri 11 Dec is outside the pattern (0h) but recorded, so it has no
        Expected. Sat and Sun have no rows, as today.
      </p>
    </section>
  );
}

export function TimesheetExpectedPrototype({
  page,
  variant,
}: {
  page: Page;
  variant: Variant;
}) {
  if (page === "export") return <ExportPreview variant={variant} />;
  const Sheet = { A: SheetA, B: SheetB, C: SheetC }[variant];
  return page === "week" ? (
    <Sheet days={daysFrom("2026-12-07", 7)} title="7 Dec – 13 Dec" />
  ) : (
    <Sheet days={daysFrom("2026-12-01", 31)} title="Dec 2026" />
  );
}
