/**
 * PROTOTYPE (#541) calendar 1, "Month": a month at a time, Monday first,
 * like any calendar. Each day lists its Holidays (dots say whose) and its
 * Milestones as chips coloured by status, a Draft's dashed; a replacing
 * Draft's changed Milestone leaves a struck-through ghost on its Live date.
 * Each Pay period's first day is flagged; clicking a flag or a chip opens
 * the period in the grid.
 */
import { Button } from "@poc/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { useState } from "react";

import {
  type CalendarProps,
  EventDetail,
  PartyDots,
  PartyToggles,
  StatusKey,
  eventsByDay,
  holidaysOn,
  offFor,
  tone,
  toneClasses,
  weekend,
} from "./calendar-shared";
import { type PartyKey, addDays, iso, statusText } from "./data";

const short = (label: string) => label.replace(/ 20(\d\d)$/, " ’$1");

export default function CalendarMonth({
  payGroup,
  chosen,
  onPeriod,
}: CalendarProps) {
  const [month, setMonth] = useState(new Date(Date.UTC(2027, 2, 1)));
  const [shown, setShown] = useState<Set<PartyKey>>(
    new Set(payGroup.parties.map(({ key }) => key)),
  );
  const parties = payGroup.parties.filter(({ key }) => shown.has(key));
  const events = eventsByDay(payGroup);
  const starts = new Map(payGroup.rows.map((row) => [iso(row.start), row]));
  // From the Monday on or before the 1st to the Sunday on or after the last.
  const first = addDays(month, -((month.getUTCDay() + 6) % 7));
  const last = new Date(
    Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0),
  );
  const days: Date[] = [];
  for (let d = first; d <= last || d.getUTCDay() !== 1; d = addDays(d, 1))
    days.push(d);
  const go = (by: number) =>
    setMonth(
      new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + by, 1)),
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Previous month"
            onClick={() => go(-1)}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Next month"
            onClick={() => go(1)}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </span>
        <h3 className="w-40 text-lg font-semibold">
          {month.toLocaleDateString("en-GB", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </h3>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setMonth(new Date(Date.UTC(2026, 11, 1)))}
        >
          Today
        </Button>
      </div>
      <PartyToggles
        parties={payGroup.parties}
        shown={shown}
        onToggle={(key) => {
          const next = new Set(shown);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          setShown(next);
        }}
      />
      <div className="grid grid-cols-7 overflow-hidden rounded-md border text-xs">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div
            key={d}
            className="border-b bg-muted/50 px-2 py-1 font-medium text-muted-foreground"
          >
            {d}
          </div>
        ))}
        {days.map((day) => {
          const inMonth = day.getUTCMonth() === month.getUTCMonth();
          const holidays = holidaysOn(parties, day);
          const off = offFor(parties, day);
          const allOff = parties.length > 0 && off.length === parties.length;
          const starting = starts.get(iso(day));
          const today = iso(day) === "2026-12-11";
          return (
            <div
              key={iso(day)}
              className={cn(
                "flex min-h-28 flex-col gap-1 border-r border-b p-1 [&:nth-child(7n)]:border-r-0",
                allOff && "bg-muted/60",
                !inMonth && "opacity-40",
              )}
            >
              <div className="flex items-start justify-between gap-1">
                <span
                  className={cn(
                    "px-1 font-medium",
                    weekend(day) && "text-muted-foreground",
                    today && "rounded-full bg-foreground text-background",
                  )}
                >
                  {day.getUTCDate()}
                </span>
                {starting && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => onPeriod(starting.key)}
                        className="flex items-center gap-1 truncate rounded px-1 text-[11px] text-muted-foreground hover:bg-muted"
                      >
                        <span
                          className={cn(
                            "inline-block h-3 w-1 rounded-sm",
                            starting.status.kind === "none"
                              ? "bg-muted-foreground/30"
                              : toneClasses[tone(starting)].stripe,
                          )}
                        />
                        {short(starting.label)} starts
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>
                      Pay period {starting.label}: {statusText(starting.status)}
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
              {holidays.map((h) => (
                <span
                  key={h.name}
                  className="flex items-center gap-1 truncate px-1 text-[11px] text-muted-foreground"
                  title={`${h.name}: ${h.parties.map((p) => `${p.role}, ${p.place}`).join("; ")}`}
                >
                  <PartyDots parties={h.parties} />
                  <span className="truncate">{h.name}</span>
                </span>
              ))}
              {(events.get(iso(day)) ?? []).map((event) => {
                const { row, milestone, cell, ghost } = event;
                const t = tone(row);
                const faded =
                  row.status.kind !== "live" && !chosen.has(row.key);
                return (
                  <Tooltip
                    key={`${row.key}-${milestone.name}-${ghost ? "g" : ""}`}
                  >
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => onPeriod(row.key)}
                        className={cn(
                          "flex items-center gap-1 truncate rounded border px-1.5 py-0.5 text-left text-[11px]",
                          ghost
                            ? "border-dashed border-muted-foreground/40 text-muted-foreground line-through"
                            : toneClasses[t].chip,
                          milestone.name === "Pay date" &&
                            !ghost &&
                            "font-semibold",
                          faded && "opacity-50",
                        )}
                      >
                        <span className="truncate">{milestone.name}</span>
                        <span className="shrink-0 opacity-60">
                          {short(row.label)}
                        </span>
                        {!ghost && cell.movedFor && (
                          <span className="size-1.5 shrink-0 rounded-full bg-sky-500" />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <EventDetail event={event} />
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          );
        })}
      </div>
      <StatusKey />
      <p className="text-xs text-muted-foreground">
        A day greyed is a non-working day for every Party shown. Dots on a
        Holiday say whose it is. Click a Milestone or a period’s start to open
        it in the grid.
      </p>
    </div>
  );
}
