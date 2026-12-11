/**
 * PROTOTYPE (#541) calendar 3, "Party lanes": nine weeks across, a day per
 * column. Above, the Pay periods as bars coloured by status. Then a lane
 * per Party, its own non-working days shaded (Holidays in its colour) and
 * the Milestones it's a Party to placed on them, so a moved Milestone sits
 * beside the day that moved it. A replacing Draft's Live date is a dashed
 * ghost. A Pay date's column runs down every lane.
 */
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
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
  StatusKey,
  eventsByDay,
  tone,
  toneClasses,
  weekend,
} from "./calendar-shared";
import { addDays, fmt, iso, statusText } from "./data";

const weeks = 9;
const initials = (name: string) =>
  name
    .split(/[\s-]+/)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 2);

export default function CalendarLanes({
  payGroup,
  chosen,
  onPeriod,
}: CalendarProps) {
  const [start, setStart] = useState(new Date(Date.UTC(2027, 1, 22)));
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const events = eventsByDay(payGroup);
  const payDates = new Set(
    payGroup.rows
      .filter((row) => row.status.kind !== "none")
      .map((row) => {
        const p = payGroup.milestones.findIndex((m) => m.name === "Pay date");
        return iso(row.cells[p]!.date);
      }),
  );
  // Each Pay period's span, as columns of the window.
  const bars = payGroup.rows
    .map((row, i) => {
      const next = payGroup.rows[i + 1]?.start ?? addDays(row.start, 31);
      const from = Math.round((+row.start - +start) / 864e5);
      const to = Math.round((+next - +start) / 864e5);
      return { row, from: Math.max(0, from), to: Math.min(days.length, to) };
    })
    .filter(({ from, to }) => to > from);
  const col = "w-8 shrink-0";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Earlier"
            onClick={() => setStart(addDays(start, -28))}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Later"
            onClick={() => setStart(addDays(start, 28))}
          >
            <ChevronRightIcon className="size-4" />
          </Button>
        </span>
        <h3 className="text-lg font-semibold">
          {fmt(days[0]!)} – {fmt(days.at(-1)!)} {days.at(-1)!.getUTCFullYear()}
        </h3>
      </div>
      <div className="overflow-x-auto rounded-md border text-xs">
        <div className="w-max">
          {/* Months and days */}
          <div className="flex border-b bg-muted/50">
            <div className="sticky left-0 z-10 w-56 shrink-0 border-r bg-muted px-2 py-1" />
            {days.map((d) => (
              <div
                key={iso(d)}
                className={cn(
                  col,
                  "flex flex-col items-center py-1",
                  weekend(d) && "text-muted-foreground",
                  d.getUTCDate() === 1 && "border-l border-foreground/30",
                  payDates.has(iso(d)) && "bg-foreground/10",
                )}
              >
                <span className="h-4 text-[10px] font-medium">
                  {d.getUTCDate() === 1 || d === days[0]
                    ? d.toLocaleDateString("en-GB", {
                        month: "short",
                        timeZone: "UTC",
                      })
                    : ""}
                </span>
                <span>{"SMTWTFS"[d.getUTCDay()]}</span>
                <span className="font-medium">{d.getUTCDate()}</span>
              </div>
            ))}
          </div>
          {/* Pay periods */}
          <div className="flex border-b">
            <div className="sticky left-0 z-10 w-56 shrink-0 border-r bg-background px-2 py-2 font-medium">
              Pay periods
            </div>
            <div className="relative h-9" style={{ width: days.length * 32 }}>
              {bars.map(({ row, from, to }) => (
                <Tooltip key={row.key}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => onPeriod(row.key)}
                      style={{
                        left: from * 32 + 2,
                        width: (to - from) * 32 - 4,
                      }}
                      className={cn(
                        "absolute top-1.5 flex h-6 items-center truncate rounded border px-2 text-left",
                        row.status.kind === "none"
                          ? "border-dashed bg-muted/40 text-muted-foreground"
                          : toneClasses[tone(row)].chip,
                        row.status.kind !== "live" &&
                          row.status.kind !== "none" &&
                          !chosen.has(row.key) &&
                          "opacity-50",
                      )}
                    >
                      {row.label} · {statusText(row.status)}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Open {row.label} in the grid</TooltipContent>
                </Tooltip>
              ))}
            </div>
          </div>
          {/* A lane per Party */}
          {payGroup.parties.map((party) => (
            <div key={party.key} className="flex border-b last:border-b-0">
              <div className="sticky left-0 z-10 flex w-56 shrink-0 flex-col justify-center gap-0.5 border-r bg-background px-2 py-1">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className={cn("size-2 rounded-full", party.dot)} />
                  {party.role}
                </span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Flag country={party.country} className="h-2.5 w-3.5" />
                  {party.name}, {party.place}
                </span>
              </div>
              {days.map((d) => {
                const key = iso(d);
                const holiday = party.holidays[key];
                const here = (events.get(key) ?? []).filter((e) =>
                  e.milestone.partyKeys.includes(party.key),
                );
                const cell = (
                  <div
                    className={cn(
                      col,
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 border-l border-transparent py-1",
                      weekend(d) && "bg-muted/60",
                      holiday && party.soft,
                      d.getUTCDate() === 1 && "border-foreground/30",
                      payDates.has(key) &&
                        !holiday &&
                        !weekend(d) &&
                        "bg-foreground/5",
                    )}
                  >
                    {holiday && (
                      <span
                        className={cn(
                          "text-[9px] leading-none font-semibold",
                          party.text,
                        )}
                      >
                        Hol
                      </span>
                    )}
                    {here.map((event) => {
                      const { row, milestone, cell: c, ghost } = event;
                      const faded =
                        row.status.kind !== "live" && !chosen.has(row.key);
                      return (
                        <Tooltip key={`${row.key}-${milestone.name}-${ghost}`}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => onPeriod(row.key)}
                              className={cn(
                                "relative flex h-5 w-7 items-center justify-center rounded border text-[10px] font-semibold",
                                ghost
                                  ? "border-dashed border-muted-foreground/50 bg-background text-muted-foreground line-through"
                                  : toneClasses[tone(row)].chip,
                                milestone.name === "Pay date" &&
                                  !ghost &&
                                  "border-2",
                                faded && "opacity-50",
                              )}
                            >
                              {initials(milestone.name)}
                              {!ghost && c.movedFor && (
                                <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-sky-500" />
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
                if (!holiday) return <div key={key}>{cell}</div>;
                return (
                  <Tooltip key={key}>
                    <TooltipTrigger asChild>{cell}</TooltipTrigger>
                    <TooltipContent>
                      {holiday}: {party.role}, {party.place}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {payGroup.milestones.map((m) => (
          <span key={m.name}>
            <strong className="text-foreground">{initials(m.name)}</strong>{" "}
            {m.name} ({m.parties})
          </span>
        ))}
      </p>
      <StatusKey />
      <p className="text-xs text-muted-foreground">
        A Milestone appears in the lane of each of its Parties. Shaded: a
        Party’s non-working day (its Holidays in its colour). A darker column is
        a Pay date.
      </p>
    </div>
  );
}
