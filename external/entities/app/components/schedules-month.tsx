import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { isoWeekdays, isoWeekdayShortNames } from "@poc/ui/lib/working-weeks";

import {
  calendarDayOf,
  dateOf,
  milestonesByDay,
  monthDays,
  monthOf,
  monthsOn,
  partiesInWords,
  periodNameOf,
  shortPeriodLabel,
  toneOf,
  tones,
  type CalendarParty,
  type CalendarPeriod,
  type DayMilestone,
} from "../lib/schedules/calendar";
import { isoWeekdayOf } from "../lib/schedules/days";
import { clashInWords } from "../lib/schedules/clashes";
import { dayLabel } from "../lib/schedules/pay-periods";
import type { Party } from "../lib/milestone-sets";
import type { Calendar } from "../lib/schedules/schedule";
import { statusColour, statusInWords } from "../lib/schedules/status";

import {
  CalendarKey,
  ClashMark,
  CycleSwatch,
  PartyDots,
  PartyToggles,
} from "./schedules-calendar";

const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function SchedulesMonth({
  parties,
  calendar,
  periods,
  span,
  today,
  month,
  onMonth,
  clashes = new Set(),
  onPeriod,
  hidden,
  onHidden,
}: {
  parties: readonly CalendarParty[];
  calendar: Calendar;
  periods: readonly CalendarPeriod[];
  span: { from: string; to: string };
  today: string;
  month: string;
  onMonth: (month: string) => void;
  clashes?: ReadonlySet<string>;
  onPeriod: (key: string) => void;
  /** The Parties whose Holidays are left out. */
  hidden: ReadonlySet<Party>;
  onHidden: (hidden: ReadonlySet<Party>) => void;
}) {
  const todaysMonth = monthOf(today);
  const shown = parties.filter(({ party }) => !hidden.has(party));
  const milestones = milestonesByDay(periods);
  const starting = new Map<string, CalendarPeriod[]>();
  for (const period of periods) {
    starting.set(period.first, [...(starting.get(period.first) ?? []), period]);
  }

  function toggle(party: Party) {
    const next = new Set(hidden);
    if (!next.delete(party)) next.add(party);
    onHidden(next);
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Previous month"
              disabled={month <= span.from}
              onClick={() => onMonth(monthsOn(month, -1))}
            >
              <ChevronLeftIcon aria-hidden className="size-4" />
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Next month"
              disabled={month >= span.to}
              onClick={() => onMonth(monthsOn(month, 1))}
            >
              <ChevronRightIcon aria-hidden className="size-4" />
            </Button>
          </span>
          <h3 className="w-40 text-lg font-semibold">
            {monthFormat.format(dateOf(month))}
          </h3>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onMonth(todaysMonth)}
          >
            Today
          </Button>
        </div>
        <PartyToggles parties={parties} hidden={hidden} onToggle={toggle} />
        <div className="grid grid-cols-7 overflow-hidden rounded-md border text-xs">
          {isoWeekdays.map((weekday) => (
            <div
              key={weekday}
              aria-hidden
              className="border-b bg-muted/50 px-2 py-1 font-medium text-muted-foreground"
            >
              {isoWeekdayShortNames[weekday]}
            </div>
          ))}
          {monthDays(month).map((day) => {
            const { holidays, off } = calendarDayOf(calendar, shown, day);
            const nonWorking = shown.length > 0 && off.length === shown.length;
            const flags = starting.get(day) ?? [];
            return (
              <div
                key={day}
                role="group"
                aria-label={`${dayLabel(day)} ${day.slice(0, 4)}`}
                data-non-working={nonWorking || undefined}
                className={cn(
                  "flex min-h-28 min-w-0 flex-col gap-1 border-r border-b p-1 [&:nth-child(7n)]:border-r-0",
                  nonWorking && "bg-muted/60",
                  monthOf(day) !== month && "opacity-40",
                )}
              >
                <div className="flex items-start justify-between gap-1">
                  <span
                    className={cn(
                      "shrink-0 px-1 font-medium",
                      isoWeekdayOf(day) > 5 && "text-muted-foreground",
                      day === today &&
                        "rounded-full bg-foreground text-background",
                    )}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {flags.length > 0 && (
                    <span className="flex min-w-0 flex-col items-end">
                      {flags.map((period) => (
                        <PeriodFlag
                          key={period.key}
                          period={period}
                          onPeriod={onPeriod}
                        />
                      ))}
                    </span>
                  )}
                </div>
                {holidays.map(({ name, parties: keeping }) => (
                  <span
                    key={name}
                    data-holiday
                    title={partiesInWords(keeping, parties)}
                    className="flex items-center gap-1 px-1 text-[11px] text-muted-foreground"
                  >
                    <PartyDots parties={keeping} />
                    <span className="truncate">{name}</span>
                  </span>
                ))}
                {(milestones.get(day) ?? []).map((milestone) => (
                  <MilestoneChip
                    key={`${milestone.period.key} ${milestone.date.milestone} ${milestone.ghost}`}
                    {...milestone}
                    clash={!milestone.ghost && clashes.has(day)}
                    onPeriod={onPeriod}
                  />
                ))}
              </div>
            );
          })}
        </div>
        <CalendarKey />
      </div>
    </TooltipProvider>
  );
}

function PeriodFlag({
  period,
  onPeriod,
}: {
  period: CalendarPeriod;
  onPeriod: (key: string) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => onPeriod(period.key)}
          aria-label={`${period.cycle.name} ${shortPeriodLabel(period.label)} starts`}
          className="flex max-w-full min-w-0 cursor-pointer items-center gap-1 rounded px-1 text-[11px] text-muted-foreground hover:bg-muted"
        >
          <span
            aria-hidden
            className={cn(
              "inline-block h-3 w-1 shrink-0 rounded-sm",
              period.status.kind === "none"
                ? "bg-muted-foreground/30"
                : tones[toneOf(period.status)].stripe,
            )}
          />
          <CycleSwatch cycle={period.cycle} />
          <span className="truncate">
            {shortPeriodLabel(period.label)} starts
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent colour={statusColour(period.status)}>
        {periodNameOf(period)}: {statusInWords(period.status)}
      </TooltipContent>
    </Tooltip>
  );
}

function MilestoneChip({
  period,
  date,
  ghost,
  clash,
  onPeriod,
}: DayMilestone & { clash: boolean; onPeriod: (key: string) => void }) {
  const tone = toneOf(period.status);
  const label = (
    <>
      <span className="min-w-0 truncate">{date.milestone}</span>{" "}
      {/* The period gives way before the Milestone does; the tooltip has it in full. */}
      <span className="min-w-0 shrink-[9999] truncate opacity-60">
        {shortPeriodLabel(period.label)}
      </span>
    </>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => onPeriod(period.key)}
          data-tone={tone}
          data-clash={clash || undefined}
          data-ghost={ghost || undefined}
          data-pay-date={(date.payDate && !ghost) || undefined}
          data-faded={period.unchosen || undefined}
          className={cn(
            "flex min-w-0 cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-left text-[11px]",
            ghost
              ? "border-dashed border-muted-foreground/40 text-muted-foreground"
              : tones[tone].chip,
            date.payDate && !ghost && "font-semibold",
            period.unchosen && "opacity-50",
          )}
        >
          {!ghost && <CycleSwatch cycle={period.cycle} />}
          {ghost ? <s className="flex min-w-0 gap-1">{label}</s> : label}
          {clash && <ClashMark />}
          {!ghost && date.moved && (
            <span
              data-moved
              aria-hidden
              className="size-1.5 shrink-0 rounded-full bg-sky-500"
            />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent colour={statusColour(period.status)}>
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">
            {date.milestone} · {periodNameOf(period)}
          </span>
          <span>
            {ghost
              ? `Live, moving to ${dayLabel(date.on)} if approved`
              : statusInWords(period.status)}
          </span>
          {!ghost && date.live && <span>Live: {dayLabel(date.live)}</span>}
          {!ghost && date.moved && <span>{date.moved}</span>}
          {clash && <span>{clashInWords}</span>}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
