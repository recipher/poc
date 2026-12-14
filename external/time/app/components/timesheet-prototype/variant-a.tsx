/**
 * PROTOTYPE (#737), throwaway. Variant A, "Week sheet": a table of days, one
 * row each, every stretch a pair of time fields typed in place, breaks shown
 * as the gap between them. Saved as it's typed; nothing is submitted, so
 * "Timesheet" names the section. Quick by copying the day before, or last
 * week into this one. A Week or Month toggle lengthens the table.
 */
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentDuplicateIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Stretch,
  type Timesheet,
  addDays,
  addMonths,
  breaks,
  dayLabel,
  daysFrom,
  daysOfMonth,
  duration,
  expectsRecord,
  kindOf,
  monthLabel,
  monthOf,
  mondayOf,
  today,
  worked,
} from "./data";
import { DayTag, StatePanel } from "./shared";

export function VariantA({ sheet }: { sheet: Timesheet }) {
  const [span, setSpan] = useState<"week" | "month">("week");
  const [monday, setMonday] = useState(mondayOf(today));
  const [month, setMonth] = useState(monthOf(today));
  const days = span === "week" ? daysFrom(monday, 7) : daysOfMonth(month);
  const total = days.reduce(
    (sum, d) => sum + worked(sheet.records[d] ?? []),
    0,
  );
  const missing = days.filter(
    (d) => d < today && expectsRecord(d) && !sheet.records[d],
  );

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Timesheet</h1>
          <p className="text-sm text-muted-foreground">
            When you started and stopped work each day. Saved as you type.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border p-0.5 text-sm">
            {(["week", "month"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpan(s)}
                className={cn(
                  "rounded px-3 py-1 capitalize",
                  span === s && "bg-foreground text-background",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Earlier"
            onClick={() =>
              span === "week"
                ? setMonday(addDays(monday, -7))
                : setMonth(addMonths(month, -1))
            }
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="min-w-48 text-center font-medium">
            {span === "week"
              ? `Week of ${dayLabel(monday)}`
              : monthLabel(month)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Later"
            onClick={() =>
              span === "week"
                ? setMonday(addDays(monday, 7))
                : setMonth(addMonths(month, 1))
            }
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
        {span === "week" && (
          <Button
            variant="outline"
            onClick={() => sheet.copyWeek(addDays(monday, -7), monday)}
          >
            <DocumentDuplicateIcon className="size-4" />
            Copy last week into empty days
          </Button>
        )}
      </div>

      {missing.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {missing.length} past Working {missing.length === 1 ? "day" : "days"}{" "}
          with nothing recorded: {missing.map(dayLabel).join(", ")}
        </p>
      )}

      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b">
            <th className="w-40 py-2 font-medium">Day</th>
            <th className="py-2 font-medium">Worked</th>
            <th className="w-24 py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day, i) => (
            <Row
              key={day}
              day={day}
              previous={i > 0 ? days[i - 1] : addDays(day, -1)}
              sheet={sheet}
            />
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-medium">
            <td className="py-2">Total</td>
            <td />
            <td className="py-2 text-right">{duration(total)}</td>
          </tr>
        </tfoot>
      </table>
      <StatePanel sheet={sheet} days={days} />
    </main>
  );
}

function Row({
  day,
  previous,
  sheet,
}: {
  day: string;
  previous: string | undefined;
  sheet: Timesheet;
}) {
  const kind = kindOf(day);
  const stretches = sheet.records[day] ?? [];
  const recordable = expectsRecord(day) || stretches.length > 0;
  const future = day > today;
  const set = (next: Stretch[]) => sheet.setDay(day, next);
  // The last earlier day with a record, to copy from.
  let source = previous;
  while (source && !sheet.records[source] && source > "2026-10-01")
    source = addDays(source, -1);

  return (
    <tr
      className={cn(
        "border-b align-top",
        kind.kind === "nonWorking"
          ? "bg-muted text-muted-foreground"
          : !expectsRecord(day) && "bg-muted/40",
        day === today && "bg-sky-50",
      )}
    >
      <td className="py-2 pr-2">
        <div className="flex flex-col gap-1">
          <span className={cn(day === today && "font-semibold")}>
            {dayLabel(day)}
          </span>
          <DayTag kind={kind} />
        </div>
      </td>
      <td className="py-2">
        {future ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {stretches.map((stretch, i) => (
              <span key={i} className="contents">
                {i > 0 && (
                  <BreakChip before={stretches[i - 1]!} after={stretch} />
                )}
                <span className="inline-flex items-center gap-1 rounded-md border px-1 py-0.5 focus-within:ring-3 focus-within:ring-ring/50">
                  <Input
                    type="time"
                    value={stretch.start}
                    className="h-7 w-24 border-0 shadow-none focus-visible:ring-0"
                    onChange={(e) =>
                      set(
                        stretches.map((s, j) =>
                          j === i ? { ...s, start: e.target.value } : s,
                        ),
                      )
                    }
                  />
                  <span className="text-muted-foreground">to</span>
                  <Input
                    type="time"
                    value={stretch.end}
                    className="h-7 w-24 border-0 shadow-none focus-visible:ring-0"
                    onChange={(e) =>
                      set(
                        stretches.map((s, j) =>
                          j === i ? { ...s, end: e.target.value } : s,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    aria-label="Remove"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => set(stretches.filter((_, j) => j !== i))}
                  >
                    <XMarkIcon className="size-4" />
                  </button>
                </span>
              </span>
            ))}
            {recordable ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const last = stretches.at(-1);
                    set([
                      ...stretches,
                      last
                        ? { start: last.end, end: last.end }
                        : { start: "09:00", end: "17:00" },
                    ]);
                  }}
                >
                  <PlusIcon className="size-4" />
                  {stretches.length ? "Stretch" : "Add"}
                </Button>
                {!stretches.length && source && sheet.records[source] && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => sheet.copyInto(source, [day])}
                  >
                    <DocumentDuplicateIcon className="size-4" />
                    Same as {dayLabel(source)}
                  </Button>
                )}
              </>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => set([{ start: "09:00", end: "13:00" }])}
              >
                <PlusIcon className="size-4" />I worked anyway
              </Button>
            )}
          </div>
        )}
      </td>
      <td className="py-2 text-right tabular-nums">
        {stretches.length ? duration(worked(stretches)) : ""}
      </td>
    </tr>
  );
}

function BreakChip({ before, after }: { before: Stretch; after: Stretch }) {
  const [gap] = breaks([before, after]);
  if (!gap) return null;
  return (
    <span
      className={cn(
        "text-xs",
        gap.minutes < 0 ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {gap.minutes < 0 ? "overlaps" : `${duration(gap.minutes)} break`}
    </span>
  );
}
