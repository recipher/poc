/**
 * PROTOTYPE (#737), throwaway. Variant C, "Timeline": each day a track from
 * 06:00 to 22:00, its stretches as bars, breaks as the hatched gaps between,
 * and Time off and Holidays laid on the same track where they fall. A day is
 * entered in time fields, as the Week sheet's, opened under its track, or
 * with one tap, "Same as yesterday". Nothing is submitted. Week or Month stacks the tracks.
 */
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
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
  breaks,
  dayLabel,
  daysFrom,
  duration,
  expectsRecord,
  kindOf,
  mondayOf,
  today,
  toMinutes,
  worked,
} from "./data";
import { DayTag, StatePanel } from "./shared";

const scaleStart = 6 * 60;
const scaleEnd = 22 * 60;
const at = (time: string) =>
  Math.min(
    100,
    Math.max(
      0,
      ((toMinutes(time) - scaleStart) / (scaleEnd - scaleStart)) * 100,
    ),
  );
const hours = [6, 8, 10, 12, 14, 16, 18, 20, 22];

export function VariantC({ sheet }: { sheet: Timesheet }) {
  const [weeks, setWeeks] = useState<1 | 5>(1);
  const [monday, setMonday] = useState(mondayOf(today));
  const first = weeks === 1 ? monday : addDays(monday, -28);
  const days = daysFrom(first, weeks * 7);
  const total = days.reduce((s, d) => s + worked(sheet.records[d] ?? []), 0);

  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Timesheet</h1>
          <p className="text-sm text-muted-foreground">
            Hover a day to edit its times, or tap Same as yesterday.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setWeeks(weeks === 1 ? 5 : 1)}
          >
            {weeks === 1 ? "Show 5 weeks" : "Show 1 week"}
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Earlier"
            onClick={() => setMonday(addDays(monday, -7 * weeks))}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="min-w-56 text-center text-sm font-medium">
            {dayLabel(first)} – {dayLabel(days.at(-1)!)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Later"
            onClick={() => setMonday(addDays(monday, 7 * weeks))}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-[9rem_1fr_5rem] items-center gap-x-3 text-xs text-muted-foreground">
        <span />
        <div className="relative h-4">
          {hours.map((h) => (
            <span
              key={h}
              className="absolute -translate-x-1/2"
              style={{
                left: `${((h * 60 - scaleStart) / (scaleEnd - scaleStart)) * 100}%`,
              }}
            >
              {String(h).padStart(2, "0")}
            </span>
          ))}
        </div>
        <span className="text-right">{duration(total)}</span>
      </div>

      <div className="flex flex-col">
        {days.map((day) => (
          <Track key={day} day={day} sheet={sheet} compact={weeks > 1} />
        ))}
      </div>
      <StatePanel sheet={sheet} days={days} />
    </main>
  );
}

function Track({
  day,
  sheet,
  compact,
}: {
  day: string;
  sheet: Timesheet;
  compact: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const kind = kindOf(day);
  const stretches = sheet.records[day] ?? [];
  const yesterday = addDays(day, -1);
  // The last earlier Working day's record, for "Same as".
  let source = yesterday;
  for (let i = 0; i < 7 && !sheet.records[source]; i++)
    source = addDays(source, -1);
  const missing = day < today && expectsRecord(day) && !stretches.length;
  const set = (next: Stretch[]) => sheet.setDay(day, next);

  const offBlock =
    kind.kind === "timeOff"
      ? kind.half === "morning"
        ? { left: 0, width: at("13:00") }
        : kind.half === "afternoon"
          ? { left: at("13:00"), width: 100 - at("13:00") }
          : { left: 0, width: 100 }
      : kind.kind === "holiday"
        ? { left: 0, width: 100 }
        : undefined;

  return (
    <div
      className={cn(
        "grid grid-cols-[9rem_1fr_5rem] items-center gap-x-3 border-b",
        compact ? "py-0.5" : "py-2",
        mondayOf(day) === day && "border-t-2 border-t-foreground/20",
      )}
    >
      <div className="flex flex-col">
        <span
          className={cn(
            "text-sm",
            day === today && "font-semibold",
            !expectsRecord(day) && "text-muted-foreground",
          )}
        >
          {dayLabel(day)}
        </span>
        {!compact && kind.kind !== "working" && <DayTag kind={kind} />}
      </div>

      <div className="flex flex-col gap-1">
        <div
          className={cn(
            "group relative rounded",
            compact ? "h-4" : "h-7",
            kind.kind === "nonWorking" ? "bg-muted/30" : "bg-muted",
            missing && "ring-1 ring-amber-500",
          )}
        >
          {offBlock && (
            <div
              className={cn(
                "absolute inset-y-0 flex items-center overflow-hidden rounded px-2 text-[10px] whitespace-nowrap",
                kind.kind === "holiday"
                  ? "bg-amber-200 text-amber-900"
                  : kind.kind === "timeOff" && kind.status === "Requested"
                    ? "border border-dashed border-emerald-600 bg-emerald-500/20"
                    : "bg-emerald-500 text-white",
              )}
              style={{ left: `${offBlock.left}%`, width: `${offBlock.width}%` }}
            >
              {!compact &&
                (kind.kind === "holiday"
                  ? kind.name
                  : kind.kind === "timeOff"
                    ? kind.type
                    : "")}
            </div>
          )}
          {breaks(stretches).map((gap, i) => (
            <div
              key={`b${i}`}
              title={`Break ${duration(Math.max(0, gap.minutes))}`}
              className="absolute inset-y-1 bg-[repeating-linear-gradient(45deg,transparent_0_3px,rgb(0_0_0/0.15)_3px_5px)]"
              style={{
                left: `${at(gap.from)}%`,
                width: `${at(gap.to) - at(gap.from)}%`,
              }}
            />
          ))}
          {stretches.map((s, i) => (
            <div
              key={i}
              title={`${s.start}–${s.end}`}
              className="absolute inset-y-0 flex items-center justify-center overflow-hidden rounded bg-sky-600 text-[10px] text-white"
              style={{
                left: `${at(s.start)}%`,
                width: `${at(s.end) - at(s.start)}%`,
              }}
            >
              {!compact && `${s.start}–${s.end}`}
            </div>
          ))}
          {day <= today && !editing && (
            <div className="absolute inset-y-0 right-1 hidden items-center gap-1 group-hover:flex">
              {!stretches.length && sheet.records[source] && (
                <button
                  type="button"
                  className="rounded bg-background px-1.5 text-[11px] shadow"
                  onClick={() => sheet.copyInto(source, [day])}
                >
                  Same as {dayLabel(source).split(" ")[0]}
                </button>
              )}
              <button
                type="button"
                aria-label="Edit"
                className="rounded bg-background p-0.5 shadow"
                onClick={() => setEditing(true)}
              >
                <PencilIcon className="size-4" />
              </button>
            </div>
          )}
        </div>
        {editing && (
          <div className="flex flex-wrap items-center gap-2">
            {stretches.map((stretch, i) => (
              <span key={i} className="contents">
                {i > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {duration(
                      Math.max(
                        0,
                        toMinutes(stretch.start) -
                          toMinutes(stretches[i - 1]!.end),
                      ),
                    )}{" "}
                    break
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-md border px-1 py-0.5 focus-within:ring-3 focus-within:ring-ring/50">
                  <Input
                    type="time"
                    autoFocus={i === 0}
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
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditing(false)}
            >
              Done
            </Button>
          </div>
        )}
      </div>

      <span className="text-right text-sm tabular-nums">
        {stretches.length ? duration(worked(stretches)) : missing ? "—" : ""}
      </span>
    </div>
  );
}
