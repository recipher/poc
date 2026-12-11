/**
 * PROTOTYPE (#541) calendar 2, "Year": twelve small months at a glance.
 * A Pay date is a filled day, other Milestones a ringed one, coloured by
 * status; a Holiday is underlined in the colours of the Parties keeping it.
 * Under each month, the Pay periods starting in it with their status.
 * Choosing a day lists what's on it beside the year; a Milestone or period
 * there opens in the grid.
 */
import { Button } from "@poc/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type CalendarProps,
  type DayEvent,
  EventDetail,
  PartyDots,
  PartyToggles,
  StatusKey,
  eventsByDay,
  holidaysOn,
  tone,
  toneClasses,
  weekend,
} from "./calendar-shared";
import { type PartyKey, addDays, fmt, iso, statusText } from "./data";

const ring: Record<ReturnType<typeof tone>, string> = {
  live: "ring-emerald-500",
  draft: "ring-amber-500",
  outOfDate: "ring-red-500",
};
const fill: Record<ReturnType<typeof tone>, string> = {
  live: "bg-emerald-600 text-white",
  draft: "bg-amber-400 text-amber-950",
  outOfDate: "bg-red-500 text-white",
};

export default function CalendarYear({
  payGroup,
  chosen,
  onPeriod,
}: CalendarProps) {
  const [year, setYear] = useState(2027);
  const [picked, setPicked] = useState<string | null>("2027-03-31");
  const [shown, setShown] = useState<Set<PartyKey>>(
    new Set(payGroup.parties.map(({ key }) => key)),
  );
  const parties = payGroup.parties.filter(({ key }) => shown.has(key));
  const events = eventsByDay(payGroup);
  const pickedDate = picked ? new Date(`${picked}T00:00:00Z`) : null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {[2026, 2027, 2028].map((y) => (
          <Button
            key={y}
            size="sm"
            variant={y === year ? "default" : "outline"}
            onClick={() => setYear(y)}
          >
            {y}
          </Button>
        ))}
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
      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 12 }, (_, m) => {
            const first = new Date(Date.UTC(year, m, 1));
            const lead = (first.getUTCDay() + 6) % 7;
            const length = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
            const periods = payGroup.rows.filter(
              (row) =>
                row.start.getUTCFullYear() === year &&
                row.start.getUTCMonth() === m,
            );
            return (
              <section key={m} className="flex flex-col gap-1">
                <h4 className="text-sm font-medium">
                  {first.toLocaleDateString("en-GB", {
                    month: "long",
                    timeZone: "UTC",
                  })}
                </h4>
                <div className="grid grid-cols-7 gap-px text-center text-[11px]">
                  {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                    <span key={i} className="text-muted-foreground">
                      {d}
                    </span>
                  ))}
                  {Array.from({ length: lead }, (_, i) => (
                    <span key={`lead-${i}`} />
                  ))}
                  {Array.from({ length }, (_, i) => {
                    const day = addDays(first, i);
                    const key = iso(day);
                    const on = (events.get(key) ?? []).filter((e) => !e.ghost);
                    const ghosts = (events.get(key) ?? []).filter(
                      (e) => e.ghost,
                    );
                    const holidays = holidaysOn(parties, day);
                    const payDate = on.find(
                      (e) => e.milestone.name === "Pay date",
                    );
                    const lead = payDate ?? on[0];
                    const faded =
                      lead &&
                      lead.row.status.kind !== "live" &&
                      !chosen.has(lead.row.key);
                    const holidayParties = holidays.flatMap((h) => h.parties);
                    const cellEl = (
                      <button
                        type="button"
                        onClick={() => setPicked(key)}
                        className={cn(
                          "relative flex h-6 items-center justify-center rounded-sm",
                          weekend(day) && "bg-muted/60 text-muted-foreground",
                          holidays.length > 0 && !weekend(day) && "bg-muted/30",
                          lead &&
                            !payDate &&
                            cn("ring-2 ring-inset", ring[tone(lead.row)]),
                          payDate &&
                            cn("font-semibold", fill[tone(payDate.row)]),
                          ghosts.length > 0 &&
                            !lead &&
                            "ring-dashed ring-1 ring-muted-foreground/60 ring-inset",
                          faded && "opacity-50",
                          picked === key &&
                            "outline-2 outline-offset-1 outline-sky-500",
                        )}
                      >
                        {day.getUTCDate()}
                        {holidayParties.length > 0 && (
                          <span className="absolute inset-x-0.5 bottom-0 flex h-0.5 gap-px">
                            {holidayParties.map((p, j) => (
                              <span key={j} className={cn("flex-1", p.dot)} />
                            ))}
                          </span>
                        )}
                        {on.some((e) => e.cell.movedFor) && (
                          <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-sky-500" />
                        )}
                      </button>
                    );
                    if (!on.length && !holidays.length && !ghosts.length)
                      return <span key={key}>{cellEl}</span>;
                    return (
                      <Tooltip key={key}>
                        <TooltipTrigger asChild>{cellEl}</TooltipTrigger>
                        <TooltipContent>
                          <span className="flex flex-col gap-0.5">
                            <span className="font-medium">{fmt(day)}</span>
                            {holidays.map((h) => (
                              <span key={h.name}>
                                {h.name} (
                                {h.parties.map((p) => p.place).join(", ")})
                              </span>
                            ))}
                            {[...on, ...ghosts].map((e) => (
                              <span
                                key={`${e.row.key}-${e.milestone.name}-${e.ghost}`}
                              >
                                {e.milestone.name} · {e.row.label}
                                {e.ghost ? " (Live, moving)" : ""}
                              </span>
                            ))}
                          </span>
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
                <ul className="mt-1 flex flex-col gap-0.5 text-[11px]">
                  {periods.map((row) => (
                    <li key={row.key}>
                      <button
                        type="button"
                        onClick={() => onPeriod(row.key)}
                        className="flex w-full items-center gap-1.5 rounded px-1 text-left hover:bg-muted"
                      >
                        <span
                          className={cn(
                            "inline-block h-3 w-1 shrink-0 rounded-sm",
                            row.status.kind === "none"
                              ? "bg-muted-foreground/30"
                              : toneClasses[tone(row)].stripe,
                          )}
                        />
                        <span className="truncate">{row.label}</span>
                        <span className="ml-auto shrink-0 text-muted-foreground">
                          {statusText(row.status).replace(" · ", " ")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <aside className="flex flex-col gap-3 text-sm xl:w-72 xl:shrink-0 xl:border-l xl:pl-6">
          {pickedDate ? (
            <DayPanel
              date={pickedDate}
              events={events.get(picked!) ?? []}
              holidays={holidaysOn(payGroup.parties, pickedDate)}
              onPeriod={onPeriod}
            />
          ) : (
            <p className="text-muted-foreground">
              Choose a day to see what’s on it.
            </p>
          )}
        </aside>
      </div>
      <StatusKey />
      <p className="text-xs text-muted-foreground">
        Filled: a Pay date. Ringed: another Milestone. Underlined: a Holiday, in
        the colours of the Parties keeping it.
      </p>
    </div>
  );
}

function DayPanel({
  date,
  events,
  holidays,
  onPeriod,
}: {
  date: Date;
  events: DayEvent[];
  holidays: ReturnType<typeof holidaysOn>;
  onPeriod: (key: string) => void;
}) {
  return (
    <>
      <h4 className="font-semibold">
        {date.toLocaleDateString("en-GB", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        })}
      </h4>
      {weekend(date) && (
        <p className="text-muted-foreground">Not in any Party’s Working week</p>
      )}
      {holidays.map((h) => (
        <p key={h.name} className="flex flex-col">
          <span className="flex items-center gap-1.5">
            <PartyDots parties={h.parties} /> {h.name}
          </span>
          <span className="pl-5 text-xs text-muted-foreground">
            {h.parties.map((p) => `${p.role}, ${p.place}`).join("; ")}
          </span>
        </p>
      ))}
      {events.length === 0 && (
        <p className="text-muted-foreground">No Milestones.</p>
      )}
      <ul className="flex flex-col gap-2">
        {events.map((event) => (
          <li key={`${event.row.key}-${event.milestone.name}-${event.ghost}`}>
            <button
              type="button"
              onClick={() => onPeriod(event.row.key)}
              className={cn(
                "w-full rounded border px-2 py-1 text-left text-xs",
                event.ghost
                  ? "border-dashed border-muted-foreground/40 text-muted-foreground"
                  : toneClasses[tone(event.row)].chip,
              )}
            >
              <EventDetail event={event} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
