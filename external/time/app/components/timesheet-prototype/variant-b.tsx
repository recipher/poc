/**
 * PROTOTYPE (#737), throwaway. Variant B, "Month sheet, submitted": the month
 * as a calendar, each day a little bar of its stretches, and a panel beside
 * it editing the day clicked. The month is a sheet the Worker submits: once
 * submitted, its days lock, and a change is a correction. Quick by copying
 * the open day onto days picked on the calendar.
 */
import {
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentDuplicateIcon,
  LockClosedIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Timesheet,
  addDays,
  addMonths,
  breaks,
  dayLabel,
  daysOfMonth,
  duration,
  expectsRecord,
  kindOf,
  monthLabel,
  monthOf,
  mondayOf,
  today,
  toMinutes,
  worked,
  weekday,
} from "./data";
import { DayTag, StatePanel } from "./shared";

const scaleStart = 6 * 60;
const scaleEnd = 22 * 60;
const at = (time: string) =>
  ((toMinutes(time) - scaleStart) / (scaleEnd - scaleStart)) * 100;

export function VariantB({ sheet }: { sheet: Timesheet }) {
  const [month, setMonth] = useState(monthOf(today));
  const [open, setOpen] = useState<string>(addDays(today, -1));
  const [picking, setPicking] = useState<string[] | undefined>();
  const days = daysOfMonth(month);
  const grid = [
    ...Array.from({ length: weekday(days[0]!) }, () => undefined),
    ...days,
  ];
  const submittedOn = sheet.submitted[month];
  const expected = days.filter((d) => d <= today && expectsRecord(d));
  const recorded = expected.filter((d) => sheet.records[d]);
  const total = days.reduce((s, d) => s + worked(sheet.records[d] ?? []), 0);

  const click = (day: string) => {
    if (picking) {
      setPicking(
        picking.includes(day)
          ? picking.filter((d) => d !== day)
          : [...picking, day],
      );
    } else setOpen(day);
  };

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Timesheet</h1>
          <p className="text-sm text-muted-foreground">
            Your hours for the month, submitted when it's complete.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Earlier"
            onClick={() => setMonth(addMonths(month, -1))}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="min-w-40 text-center font-medium">
            {monthLabel(month)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Later"
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </header>

      <section
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4",
          submittedOn && "border-emerald-600 bg-emerald-50",
        )}
      >
        <div className="flex items-center gap-3 text-sm">
          {submittedOn ? (
            <>
              <CheckCircleIcon className="size-4 text-emerald-700" />
              <span>
                Submitted {dayLabel(submittedOn)}. Changes now go as
                corrections, with a reason.
              </span>
            </>
          ) : (
            <span>
              <strong>Draft.</strong> {recorded.length} of {expected.length}{" "}
              Working days so far recorded · {duration(total)}
            </span>
          )}
        </div>
        {!submittedOn && (
          <Button
            disabled={recorded.length < expected.length}
            onClick={() => sheet.submit(month)}
          >
            Submit {monthLabel(month)}
          </Button>
        )}
      </section>

      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="min-w-0 flex-1">
          {picking && (
            <p className="mb-2 rounded-md bg-sky-50 px-3 py-2 text-sm">
              Click the days to copy {dayLabel(open)} onto, then Paste in the
              panel.
            </p>
          )}
          <div className="grid grid-cols-7 gap-1 text-xs">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="px-1 pb-1 text-muted-foreground">
                {d}
              </div>
            ))}
            {grid.map((day, i) =>
              day ? (
                <Cell
                  key={day}
                  day={day}
                  sheet={sheet}
                  open={day === open}
                  picked={picking?.includes(day) ?? false}
                  onClick={() => click(day)}
                />
              ) : (
                <div key={`pad-${i}`} />
              ),
            )}
          </div>
        </div>
        <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:w-96 xl:shrink-0 xl:self-start">
          <DayPanel
            day={open}
            sheet={sheet}
            locked={Boolean(sheet.submitted[monthOf(open)])}
            picking={picking}
            onPick={() => setPicking([])}
            onPaste={() => {
              sheet.copyInto(
                open,
                (picking ?? []).filter((d) => !sheet.submitted[monthOf(d)]),
              );
              setPicking(undefined);
            }}
            onCancelPick={() => setPicking(undefined)}
          />
          <Button
            variant="outline"
            onClick={() =>
              sheet.copyWeek(addDays(mondayOf(open), -7), mondayOf(open))
            }
          >
            <DocumentDuplicateIcon className="size-4" />
            Copy the week before into {dayLabel(mondayOf(open))}'s week
          </Button>
        </aside>
      </div>
      <StatePanel sheet={sheet} days={days} />
    </main>
  );
}

function Cell({
  day,
  sheet,
  open,
  picked,
  onClick,
}: {
  day: string;
  sheet: Timesheet;
  open: boolean;
  picked: boolean;
  onClick: () => void;
}) {
  const kind = kindOf(day);
  const stretches = sheet.records[day] ?? [];
  const missing = day < today && expectsRecord(day) && !stretches.length;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-24 flex-col gap-1 rounded-md border p-1.5 text-left hover:border-foreground",
        !expectsRecord(day) && "bg-muted/50",
        kind.kind === "holiday" && "bg-amber-50",
        kind.kind === "timeOff" && !kind.half && "bg-emerald-500/15",
        missing && "border-amber-500",
        open && "ring-2 ring-foreground",
        picked && "ring-2 ring-sky-500",
        day > today && "opacity-60",
      )}
    >
      <div className="flex items-center justify-between">
        <span className={cn(day === today && "font-bold")}>
          {Number(day.slice(8))}
        </span>
        {stretches.length > 0 && (
          <span className="tabular-nums">{duration(worked(stretches))}</span>
        )}
      </div>
      {kind.kind !== "working" && kind.kind !== "nonWorking" && (
        <span className="truncate text-[10px] text-muted-foreground">
          {kind.kind === "holiday"
            ? kind.name
            : `${kind.type}${kind.half ? ` (${kind.half})` : ""}`}
        </span>
      )}
      {stretches.length > 0 && (
        <div className="relative mt-auto h-2 rounded bg-muted">
          {stretches.map((s, i) => (
            <div
              key={i}
              className="absolute inset-y-0 rounded bg-sky-600"
              style={{
                left: `${at(s.start)}%`,
                width: `${at(s.end) - at(s.start)}%`,
              }}
            />
          ))}
        </div>
      )}
      {missing && (
        <span className="mt-auto text-[10px] text-amber-700">Not recorded</span>
      )}
    </button>
  );
}

function DayPanel({
  day,
  sheet,
  locked,
  picking,
  onPick,
  onPaste,
  onCancelPick,
}: {
  day: string;
  sheet: Timesheet;
  locked: boolean;
  picking: string[] | undefined;
  onPick: () => void;
  onPaste: () => void;
  onCancelPick: () => void;
}) {
  const stretches = sheet.records[day] ?? [];
  const set = (next: typeof stretches) => sheet.setDay(day, next);
  const gaps = breaks(stretches);
  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{dayLabel(day)}</h2>
        <DayTag kind={kindOf(day)} />
      </div>
      {locked && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LockClosedIcon className="size-4" /> In a submitted month: read-only
          here, corrected by asking.
        </p>
      )}
      {day > today ? (
        <p className="text-sm text-muted-foreground">
          A day still to come can't be recorded.
        </p>
      ) : (
        <>
          <ol className="flex flex-col gap-2">
            {stretches.map((s, i) => (
              <li key={i} className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    disabled={locked}
                    value={s.start}
                    onChange={(e) =>
                      set(
                        stretches.map((x, j) =>
                          j === i ? { ...x, start: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <span className="text-muted-foreground">–</span>
                  <Input
                    type="time"
                    disabled={locked}
                    value={s.end}
                    onChange={(e) =>
                      set(
                        stretches.map((x, j) =>
                          j === i ? { ...x, end: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  {!locked && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Remove"
                      onClick={() => set(stretches.filter((_, j) => j !== i))}
                    >
                      <XMarkIcon className="size-4" />
                    </Button>
                  )}
                </div>
                {gaps[i] && (
                  <p className="pl-2 text-xs text-muted-foreground">
                    Break {gaps[i].from}–{gaps[i].to} ·{" "}
                    {duration(Math.max(0, gaps[i].minutes))}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {!locked && (
            <Button
              variant="outline"
              onClick={() =>
                set([
                  ...stretches,
                  stretches.length
                    ? {
                        start: stretches.at(-1)!.end,
                        end: stretches.at(-1)!.end,
                      }
                    : { start: "09:00", end: "17:00" },
                ])
              }
            >
              <PlusIcon className="size-4" /> Add a stretch
            </Button>
          )}
          <p className="text-sm">
            Worked <strong>{duration(worked(stretches))}</strong>
            {gaps.length > 0 &&
              ` · breaks ${duration(gaps.reduce((s, g) => s + Math.max(0, g.minutes), 0))}`}
          </p>
          {stretches.length > 0 &&
            (picking ? (
              <div className="flex gap-2">
                <Button onClick={onPaste} disabled={!picking.length}>
                  Paste onto {picking.length} days
                </Button>
                <Button variant="ghost" onClick={onCancelPick}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="ghost" onClick={onPick}>
                <DocumentDuplicateIcon className="size-4" /> Copy this day onto
                others…
              </Button>
            ))}
        </>
      )}
    </section>
  );
}
