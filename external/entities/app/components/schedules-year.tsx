import { StatusDot } from "@poc/ui/components/status-dot";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { YearSelect } from "@poc/ui/components/year-select";
import { formatDate, formatDateInFull, formatMonth } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactElement } from "react";

import { partyNames, type Party } from "../lib/milestone-sets";
import {
  calendarDayOf,
  chipLookOf,
  hasClosure,
  chipLooks,
  milestonesByDay,
  monthsOn,
  partiesInWords,
  periodNameOf,
  type CalendarParty,
  type CalendarPeriod,
  type DayHoliday,
  type DayMilestone,
} from "../lib/schedules/calendar";
import {
  addDays,
  isoFrom,
  isoWeekdayOf,
  monthEnd,
  partsOf,
} from "../lib/schedules/days";
import { clashInWords } from "../lib/schedules/clashes";
import { dayLabel } from "../lib/schedules/pay-periods";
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

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

export function SchedulesYear({
  parties,
  calendar,
  periods,
  span,
  today,
  year,
  onYear,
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
  year: number;
  onYear: (year: number) => void;
  clashes?: ReadonlySet<string>;
  onPeriod: (key: string) => void;
  /** The Parties whose Holidays are left out. */
  hidden: ReadonlySet<Party>;
  onHidden: (hidden: ReadonlySet<Party>) => void;
}) {
  const [chosen, setChosen] = useState(today);
  const shown = parties.filter(({ party }) => !hidden.has(party));
  const milestones = milestonesByDay(periods);

  function toggle(party: Party) {
    const next = new Set(hidden);
    if (!next.delete(party)) next.add(party);
    onHidden(next);
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-3">
        <YearSelect year={year} years={yearsOf(span)} onChoose={onYear} />
        <PartyToggles parties={parties} hidden={hidden} onToggle={toggle} />
        <div className="flex flex-col gap-6 xl:flex-row">
          {/* As many months to a row as leave room for a day's marks. */}
          <div className="@container flex-1">
            <div className="grid grid-cols-1 gap-x-6 gap-y-5 @sm:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
              {Array.from({ length: 12 }, (_, index) => (
                <Month
                  key={index}
                  month={isoFrom(year, index + 1, 1)}
                  periods={periods}
                  today={today}
                  chosen={chosen}
                  onChosen={setChosen}
                  onPeriod={onPeriod}
                  dayOf={(day) => {
                    const { holidays, off } = calendarDayOf(
                      calendar,
                      shown,
                      day,
                    );
                    return {
                      holidays,
                      parties,
                      milestones: milestones.get(day) ?? [],
                      clash: clashes.has(day),
                      // Greyed only when nobody shown works.
                      nonWorking:
                        shown.length > 0 && off.length === shown.length,
                    };
                  }}
                />
              ))}
            </div>
          </div>
          <ChosenDay
            day={chosen}
            {...calendarDayOf(calendar, shown, chosen)}
            parties={parties}
            milestones={milestones.get(chosen) ?? []}
            clash={clashes.has(chosen)}
            onPeriod={onPeriod}
          />
        </div>
        <CalendarKey />
        <p className="text-xs text-muted-foreground">
          Tinted by status: a Pay date, in bold, or another Milestone. Along the
          bottom: its Cycles. Along the top: a Holiday or Closure, in the
          colours of the Parties keeping it.
        </p>
      </div>
    </TooltipProvider>
  );
}

function yearsOf(span: { from: string; to: string }): number[] {
  const years: number[] = [];
  for (
    let each = partsOf(span.from).year;
    each <= partsOf(span.to).year;
    each++
  )
    years.push(each);
  return years;
}

interface YearDay {
  holidays: DayHoliday[];
  parties: readonly CalendarParty[];
  milestones: DayMilestone[];
  clash: boolean;
  nonWorking: boolean;
}

function Month({
  month,
  periods,
  today,
  chosen,
  onChosen,
  onPeriod,
  dayOf,
}: {
  month: string;
  periods: readonly CalendarPeriod[];
  today: string;
  chosen: string;
  onChosen: (day: string) => void;
  onPeriod: (key: string) => void;
  dayOf: (day: string) => YearDay;
}) {
  const label = formatMonth(month);
  const days: string[] = [];
  for (let day = month; day <= monthEnd(month); day = addDays(day, 1))
    days.push(day);
  const next = monthsOn(month, 1);
  const starting = periods.filter(
    ({ first }) => first >= month && first < next,
  );
  return (
    <section role="group" aria-label={label} className="flex flex-col gap-1">
      <h4 className="text-sm font-medium">{label.split(" ")[0]}</h4>
      <div className="grid grid-cols-7 gap-0.5 text-center text-2xs">
        {weekdays.map((weekday, index) => (
          <span key={index} aria-hidden className="text-muted-foreground">
            {weekday}
          </span>
        ))}
        {Array.from({ length: isoWeekdayOf(month) - 1 }, (_, index) => (
          <span key={`lead ${index}`} aria-hidden />
        ))}
        {days.map((day) => (
          <Day
            key={day}
            day={day}
            {...dayOf(day)}
            today={day === today}
            chosen={day === chosen}
            onChosen={() => onChosen(day)}
          />
        ))}
      </div>
      <ul className="mt-1 flex flex-col gap-0.5 text-2xs">
        {starting.map((period) => (
          <li key={period.key}>
            <button
              type="button"
              onClick={() => onPeriod(period.key)}
              className="flex w-full cursor-pointer flex-wrap items-center gap-x-1.5 rounded px-1 text-left hover:bg-muted"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <CycleSwatch cycle={period.cycle} />
                {period.status.kind === "none" ? (
                  <span aria-hidden className="size-2 shrink-0" />
                ) : (
                  <StatusDot tone={statusTone(period.status)} />
                )}
                <span className="truncate">{periodNameOf(period)}</span>
              </span>
              <span className="ml-auto shrink-0 text-muted-foreground">
                {statusInWords(period.status)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Day({
  day,
  holidays,
  parties,
  milestones,
  clash,
  nonWorking,
  today,
  chosen,
  onChosen,
}: YearDay & {
  day: string;
  today: boolean;
  chosen: boolean;
  onChosen: () => void;
}) {
  const on = milestones.filter(({ ghost }) => !ghost);
  const payDate = on.find(({ date }) => date.payDate);
  const lead = payDate ?? on[0];
  const look = lead && chipLookOf(lead.period.status);
  const mark = payDate
    ? "pay-date"
    : lead
      ? "milestone"
      : milestones.length > 0
        ? "ghost"
        : undefined;
  const cycles = [
    ...new Map(
      on.map(({ period }) => [
        period.cycle.swatch + period.cycle.name,
        period.cycle,
      ]),
    ).values(),
  ];
  const button = (
    <button
      type="button"
      aria-label={formatDate(day, { weekday: true })}
      aria-pressed={chosen}
      onClick={onChosen}
      data-mark={mark}
      data-tone={look}
      data-faded={lead?.period.unchosen || undefined}
      data-non-working={nonWorking || undefined}
      data-closure={hasClosure(holidays) || undefined}
      data-clash={clash || undefined}
      className={cn(
        "relative flex h-7 cursor-pointer items-center justify-center rounded-sm",
        nonWorking && !look && "day-non-working",
        hasClosure(holidays) && "day-closure",
        look && cn("border", chipLooks[look]),
        payDate && "font-semibold",
        mark === "ghost" &&
          "outline-1 outline-offset-[-2px] outline-muted-foreground/60 outline-dashed",
        lead?.period.unchosen && "opacity-50",
        chosen && "outline-2 outline-offset-1 outline-ring",
      )}
    >
      {/* Cut to the day's rounded corners, which the clash's mark is outside. */}
      <span
        aria-hidden
        className="absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <HolidayLine holidays={holidays} />
        {cycles.length > 0 && (
          <span className="absolute inset-x-0 bottom-0 flex h-1.5 gap-px border-t-2 border-background bg-background">
            {cycles.map((cycle) => (
              <span
                key={cycle.swatch + cycle.name}
                data-swatch
                className={cn("flex-1", cycle.swatch)}
              />
            ))}
          </span>
        )}
      </span>
      <span
        className={cn(
          "relative",
          today && "day-today text-foreground",
          hasClosure(holidays) && "rounded-sm bg-background px-0.5",
        )}
      >
        {Number(day.slice(8))}
      </span>
      {on.some(({ date }) => date.moved) && (
        <MovedMark className="absolute top-0.5 left-0.5 size-2" />
      )}
      {clash && <ClashMark className="absolute -top-1 -right-1 size-2.5" />}
    </button>
  );
  if (holidays.length === 0 && milestones.length === 0) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent tone={lead && statusTone(lead.period.status)}>
        <DayInWords
          day={day}
          holidays={holidays}
          parties={parties}
          milestones={milestones}
          clash={clash}
        />
      </TooltipContent>
    </Tooltip>
  );
}

function DayInWords({
  day,
  holidays,
  parties,
  milestones,
  clash,
}: {
  day: string;
  holidays: readonly DayHoliday[];
  parties: readonly CalendarParty[];
  milestones: readonly DayMilestone[];
  clash: boolean;
}): ReactElement {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-medium">{dayLabel(day)}</span>
      {holidays.map(({ name, parties: keeping }) => (
        <span key={name}>
          {name}: {partiesInWords(keeping, parties)}
        </span>
      ))}
      {milestones.map(({ period, date, ghost }) => (
        <span key={`${period.key} ${date.milestone} ${ghost}`}>
          {date.milestone} · {periodNameOf(period)}
          {ghost ? " (Live, moving)" : `: ${statusInWords(period.status)}`}
        </span>
      ))}
      {clash && <span>{clashInWords}</span>}
    </span>
  );
}

function ChosenDay({
  day,
  holidays,
  off,
  parties,
  milestones,
  clash,
  onPeriod,
}: {
  day: string;
  holidays: readonly DayHoliday[];
  off: readonly Party[];
  parties: readonly CalendarParty[];
  milestones: readonly DayMilestone[];
  clash: boolean;
  onPeriod: (key: string) => void;
}) {
  const nameOf = (party: Party) =>
    parties.find((each) => each.party === party)?.name;
  return (
    <section
      aria-label="Chosen day"
      className="text-sm xl:w-72 xl:shrink-0 xl:border-l xl:pl-6"
    >
      <div className="flex flex-col gap-3 xl:sticky xl:top-4">
        <h4 className="font-semibold">{formatDateInFull(day)}</h4>
        {off.length > 0 && holidays.length === 0 && (
          <p className="text-muted-foreground">
            Not a Working day for {partiesInWords(off, parties)}
          </p>
        )}
        {holidays.map(({ name, parties: keeping }) => (
          <p key={name} className="flex flex-col">
            <span className="flex items-center gap-1.5">
              <PartyRings parties={keeping} />
              <span>{name}</span>
            </span>
            <span className="pl-5 text-xs text-muted-foreground">
              {keeping
                .map((party) => `${partyNames[party]}, ${nameOf(party)}`)
                .join("; ")}
            </span>
          </p>
        ))}
        {holidays.length === 0 && milestones.length === 0 && (
          <p className="text-muted-foreground">Nothing on this day.</p>
        )}
        {clash && (
          <p className="flex items-center gap-1.5 text-warning-text">
            <ClashMark className="size-4" />
            {clashInWords}
          </p>
        )}
        {milestones.length > 0 && (
          <ul className="flex flex-col gap-2">
            {milestones.map(({ period, date, ghost }) => (
              <li key={`${period.key} ${date.milestone} ${ghost}`}>
                <ScheduleChip
                  milestone={{ period, date, ghost }}
                  onClick={() => onPeriod(period.key)}
                  className="flex-col px-2 py-1 text-xs"
                >
                  {ghost ? (
                    <s>
                      {date.milestone} · {periodNameOf(period)}
                    </s>
                  ) : (
                    <span>
                      {date.milestone} · {periodNameOf(period)}
                    </span>
                  )}
                  <span className="font-normal">
                    {ghost
                      ? `Live, moving to ${dayLabel(date.on)} if approved`
                      : statusInWords(period.status)}
                  </span>
                  {!ghost && date.live && (
                    <span className="font-normal">
                      Live: {dayLabel(date.live)}
                    </span>
                  )}
                  {!ghost && date.moved && (
                    <span className="flex items-start gap-1 font-normal">
                      <MovedMark className="mt-0.5" />
                      {date.moved}
                    </span>
                  )}
                </ScheduleChip>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
