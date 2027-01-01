import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { StatusDot } from "@poc/ui/components/status-dot";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { formatDateInFull, formatMonth } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { isoWeekdays, isoWeekdayShortNames } from "@poc/ui/lib/working-weeks";

import {
  calendarDayOf,
  hasClosure,
  milestonesByDay,
  monthDays,
  monthOf,
  monthsOn,
  partiesInWords,
  cycleNameOf,
  periodNameOf,
  shortPeriodLabel,
  type CalendarParty,
  type CalendarPeriod,
  type DayMilestone,
} from "../lib/schedules/calendar";
import { clashInWords } from "../lib/schedules/clashes";
import { dayLabel } from "../lib/schedules/pay-periods";
import type { Party } from "../lib/milestone-sets";
import type { Calendar } from "../lib/schedules/schedule";
import { statusTone, statusInWords } from "../lib/schedules/status";

import {
  CalendarKey,
  ClashMark,
  CycleSwatch,
  HolidayLine,
  MovedMark,
  PartyRings,
  PartyToggles,
  ScheduleChip,
} from "./schedules-calendar";

/** Words on a Closure's stripes, which can't be read across them. */
const clearOfStripes = "rounded-sm bg-background";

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
          <h3 className="w-40 text-lg font-semibold">{formatMonth(month)}</h3>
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
                aria-label={formatDateInFull(day)}
                data-non-working={nonWorking || undefined}
                data-closure={hasClosure(holidays) || undefined}
                className={cn(
                  "relative flex min-h-28 min-w-0 flex-col gap-1 border-r border-b p-1 [&:nth-child(7n)]:border-r-0",
                  nonWorking && "day-non-working",
                  hasClosure(holidays) && "day-closure",
                  monthOf(day) !== month && "opacity-40",
                )}
              >
                <HolidayLine holidays={holidays} />
                <div className="flex items-start justify-between gap-1">
                  <span
                    className={cn(
                      "shrink-0 px-1 font-medium",
                      hasClosure(holidays) && clearOfStripes,
                      day === today && "day-today text-foreground",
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
                    className={cn(
                      "flex items-center gap-1 px-1 text-2xs text-muted-foreground",
                      hasClosure(holidays) && clearOfStripes,
                    )}
                  >
                    <PartyRings parties={keeping} />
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
          aria-label={`Starts ${shortPeriodLabel(period.label)}, ${cycleNameOf(period.cycle)}, ${statusInWords(period.status)}`}
          className="flex max-w-full min-w-0 cursor-pointer items-center gap-1 rounded text-2xs text-muted-foreground hover:bg-muted sm:px-1"
        >
          <CycleSwatch cycle={period.cycle} />
          {period.status.kind !== "none" && (
            <StatusDot tone={statusTone(period.status)} />
          )}
          <span className="truncate">
            Starts {shortPeriodLabel(period.label)}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent tone={statusTone(period.status)}>
        {periodNameOf(period)}: {statusInWords(period.status)}
      </TooltipContent>
    </Tooltip>
  );
}

function MilestoneChip({
  clash,
  onPeriod,
  ...milestone
}: DayMilestone & { clash: boolean; onPeriod: (key: string) => void }) {
  const { period, date, ghost } = milestone;
  const label = (
    <>
      <span className="min-w-0 truncate">{date.milestone}</span>{" "}
      {/* The period gives way before the Milestone does; the tooltip has it in full. */}
      <span className="min-w-0 shrink-[9999] truncate font-normal">
        {shortPeriodLabel(period.label)}
      </span>
    </>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <ScheduleChip
          milestone={milestone}
          onClick={() => onPeriod(period.key)}
          data-tone={statusTone(period.status)}
          data-clash={clash || undefined}
          data-ghost={ghost || undefined}
          data-pay-date={(date.payDate && !ghost) || undefined}
          data-faded={period.unchosen || undefined}
          className="items-center gap-0.5 overflow-hidden px-0.5 py-0.5 text-2xs sm:gap-1 sm:px-1.5"
        >
          {ghost ? <s className="flex min-w-0 gap-1">{label}</s> : label}
          {(clash || (!ghost && date.moved)) && (
            <span className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
              {clash && <ClashMark />}
              {!ghost && date.moved && <MovedMark />}
            </span>
          )}
        </ScheduleChip>
      </TooltipTrigger>
      <TooltipContent tone={statusTone(period.status)}>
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
