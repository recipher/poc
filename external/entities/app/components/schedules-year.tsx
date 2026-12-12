// The Schedules tab's Year calendar.
import { Button } from "@poc/ui/components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactElement } from "react";

import { partyNames, type Party } from "../lib/milestone-sets";
import {
  calendarDayOf,
  dateOf,
  milestonesByDay,
  monthsOn,
  partiesInWords,
  partyColours,
  toneOf,
  tones,
  type CalendarParty,
  type CalendarPeriod,
  type DayHoliday,
  type DayMilestone,
  type Tone,
} from "../lib/schedules/calendar";
import {
  addDays,
  isoFrom,
  isoWeekdayOf,
  monthEnd,
  partsOf,
} from "../lib/schedules/days";
import { dayLabel } from "../lib/schedules/pay-periods";
import type { Calendar } from "../lib/schedules/schedule";
import { statusInWords } from "../lib/schedules/status";

import { CalendarKey, PartyDots, PartyToggles } from "./schedules-calendar";

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  timeZone: "UTC",
});

const fullDayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** A Pay date's fill, by its Schedule's tone. */
const fills: Record<Tone, string> = {
  live: "bg-emerald-600 text-white",
  draft: "bg-amber-400 text-amber-950",
  "out-of-date": "bg-red-500 text-white",
};

/** Another Milestone's ring, by its Schedule's tone. */
const rings: Record<Tone, string> = {
  live: "ring-2 ring-inset ring-emerald-500",
  draft: "ring-2 ring-inset ring-amber-500",
  "out-of-date": "ring-2 ring-inset ring-red-500",
};

/**
 * A year at a time as twelve small months, with a button per year of
 * `span` (the 1sts of its first and last months), opening on `today`'s.
 * A day with a Pay date is filled, one with another Milestone ringed,
 * coloured by its Schedule's status (an unchosen Draft's faded); one with
 * only the Live date a replacing Draft moves is ringed dashed. A Holiday
 * underlines its day in the colours of the Parties keeping it, and the
 * "Holidays of" toggles leave a Party's out. Each day with something on
 * it says what in a tooltip. Under each month are the Pay periods
 * starting in it, with their status. Choosing a day lists its Holidays,
 * with whose, and its Milestones beside the year. Choosing a period or a
 * Milestone calls `onPeriod` with the period's first day.
 */
export function SchedulesYear({
  parties,
  calendar,
  periods,
  span,
  today,
  onPeriod,
}: {
  parties: readonly CalendarParty[];
  calendar: Calendar;
  periods: readonly CalendarPeriod[];
  span: { from: string; to: string };
  today: string;
  onPeriod: (first: string) => void;
}) {
  const [year, setYear] = useState(partsOf(today).year);
  const [chosen, setChosen] = useState(today);
  const [hidden, setHidden] = useState<ReadonlySet<Party>>(new Set());
  const shown = parties.filter(({ party }) => !hidden.has(party));
  const milestones = milestonesByDay(periods);
  const years = yearsOf(span);

  function toggle(party: Party) {
    const next = new Set(hidden);
    if (!next.delete(party)) next.add(party);
    setHidden(next);
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-3">
        <div
          role="group"
          aria-label="Year"
          className="flex flex-wrap items-center gap-2"
        >
          {years.map((each) => (
            <Button
              key={each}
              size="sm"
              variant={each === year ? "default" : "outline"}
              aria-pressed={each === year}
              onClick={() => setYear(each)}
            >
              {each}
            </Button>
          ))}
        </div>
        <PartyToggles parties={parties} hidden={hidden} onToggle={toggle} />
        <div className="flex flex-col gap-6 xl:flex-row">
          <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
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
                  const { holidays, off } = calendarDayOf(calendar, shown, day);
                  return {
                    holidays,
                    parties,
                    milestones: milestones.get(day) ?? [],
                    // Greyed only when nobody shown works.
                    nonWorking: shown.length > 0 && off.length === shown.length,
                  };
                }}
              />
            ))}
          </div>
          <ChosenDay
            day={chosen}
            {...calendarDayOf(calendar, shown, chosen)}
            parties={parties}
            milestones={milestones.get(chosen) ?? []}
            onPeriod={onPeriod}
          />
        </div>
        <CalendarKey />
        <p className="text-xs text-muted-foreground">
          Filled: a Pay date. Ringed: another Milestone. Underlined: a Holiday,
          in the colours of the Parties keeping it.
        </p>
      </div>
    </TooltipProvider>
  );
}

/** The years of `span`, each once. */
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

/**
 * What a small month draws on a day, with the Pay group's Parties, to
 * name those keeping its Holidays.
 */
interface YearDay {
  holidays: DayHoliday[];
  parties: readonly CalendarParty[];
  milestones: DayMilestone[];
  nonWorking: boolean;
}

/** A small month: its days, then the Pay periods starting in it. */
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
  onPeriod: (first: string) => void;
  dayOf: (day: string) => YearDay;
}) {
  const name = monthFormat.format(dateOf(month));
  const days: string[] = [];
  for (let day = month; day <= monthEnd(month); day = addDays(day, 1))
    days.push(day);
  const next = monthsOn(month, 1);
  const starting = periods.filter(
    ({ first }) => first >= month && first < next,
  );
  return (
    <section
      role="group"
      aria-label={`${name} ${partsOf(month).year}`}
      className="flex flex-col gap-1"
    >
      <h4 className="text-sm font-medium">{name}</h4>
      <div className="grid grid-cols-7 gap-px text-center text-[11px]">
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
      <ul className="mt-1 flex flex-col gap-0.5 text-[11px]">
        {starting.map((period) => (
          <li key={period.first}>
            <button
              type="button"
              onClick={() => onPeriod(period.first)}
              className="flex w-full cursor-pointer items-center gap-1.5 rounded px-1 text-left hover:bg-muted"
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
              <span className="truncate">{period.label}</span>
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

/**
 * A day of a small month: filled for a Pay date, else ringed for another
 * Milestone (dashed for only a Live date a Draft moves), underlined for
 * its Holidays, with a tooltip saying what's on it should anything be.
 */
function Day({
  day,
  holidays,
  parties,
  milestones,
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
  const tone = lead && toneOf(lead.period.status);
  const mark = payDate
    ? "filled"
    : lead
      ? "ringed"
      : milestones.length > 0
        ? "ghost"
        : undefined;
  const underline = [
    ...new Set(holidays.flatMap(({ parties: keeping }) => keeping)),
  ] as Party[];
  const button = (
    <button
      type="button"
      aria-label={`${dayLabel(day)} ${day.slice(0, 4)}`}
      aria-pressed={chosen}
      onClick={onChosen}
      data-mark={mark}
      data-tone={tone}
      data-faded={lead?.period.unchosen || undefined}
      data-non-working={nonWorking || undefined}
      className={cn(
        "relative flex h-6 cursor-pointer items-center justify-center rounded-sm",
        nonWorking && "bg-muted/60 text-muted-foreground",
        tone && (payDate ? cn("font-semibold", fills[tone]) : rings[tone]),
        mark === "ghost" &&
          "outline-1 outline-offset-[-2px] outline-muted-foreground/60 outline-dashed",
        lead?.period.unchosen && "opacity-50",
        today && "underline decoration-2 underline-offset-2",
        chosen && "outline-2 outline-offset-1 outline-sky-500",
      )}
    >
      {Number(day.slice(8))}
      {underline.length > 0 && (
        <span
          aria-hidden
          className="absolute inset-x-0.5 bottom-0 flex h-0.5 gap-px"
        >
          {underline.map((party) => (
            <span
              key={party}
              data-underline={party}
              className={cn("flex-1", partyColours[party].dot)}
            />
          ))}
        </span>
      )}
      {on.some(({ date }) => date.moved) && (
        <span
          aria-hidden
          data-moved
          className="absolute top-0.5 right-0.5 size-1 rounded-full bg-sky-500"
        />
      )}
    </button>
  );
  if (holidays.length === 0 && milestones.length === 0) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>
        <DayInWords
          day={day}
          holidays={holidays}
          parties={parties}
          milestones={milestones}
        />
      </TooltipContent>
    </Tooltip>
  );
}

/** A day's Holidays, with whose, and its Milestones, in a tooltip. */
function DayInWords({
  day,
  holidays,
  parties,
  milestones,
}: {
  day: string;
  holidays: readonly DayHoliday[];
  parties: readonly CalendarParty[];
  milestones: readonly DayMilestone[];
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
        <span key={`${period.first} ${date.milestone} ${ghost}`}>
          {date.milestone} · {period.label}
          {ghost ? " (Live, moving)" : ""}
        </span>
      ))}
    </span>
  );
}

/**
 * The chosen day beside the year: its Holidays, each with the Parties
 * keeping it by role and name, and its Milestones, each choosing its
 * period.
 */
function ChosenDay({
  day,
  holidays,
  off,
  parties,
  milestones,
  onPeriod,
}: {
  day: string;
  holidays: readonly DayHoliday[];
  off: readonly Party[];
  parties: readonly CalendarParty[];
  milestones: readonly DayMilestone[];
  onPeriod: (first: string) => void;
}) {
  const nameOf = (party: Party) =>
    parties.find((each) => each.party === party)?.name;
  return (
    <section
      aria-label="Chosen day"
      className="flex flex-col gap-3 text-sm xl:w-72 xl:shrink-0 xl:border-l xl:pl-6"
    >
      <h4 className="font-semibold">
        {fullDayFormat.format(dateOf(day)).replace(",", "")}
      </h4>
      {off.length > 0 && holidays.length === 0 && (
        <p className="text-muted-foreground">
          Not a working day for {partiesInWords(off, parties)}
        </p>
      )}
      {holidays.map(({ name, parties: keeping }) => (
        <p key={name} className="flex flex-col">
          <span className="flex items-center gap-1.5">
            <PartyDots parties={keeping} />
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
      {milestones.length > 0 && (
        <ul className="flex flex-col gap-2">
          {milestones.map(({ period, date, ghost }) => (
            <li key={`${period.first} ${date.milestone} ${ghost}`}>
              <button
                type="button"
                onClick={() => onPeriod(period.first)}
                className={cn(
                  "flex w-full cursor-pointer flex-col rounded border px-2 py-1 text-left text-xs",
                  ghost
                    ? "border-dashed border-muted-foreground/40 text-muted-foreground"
                    : tones[toneOf(period.status)].chip,
                  date.payDate && !ghost && "font-semibold",
                  period.unchosen && "opacity-50",
                )}
              >
                <span>
                  {ghost ? (
                    <s>
                      {date.milestone} · {period.label}
                    </s>
                  ) : (
                    `${date.milestone} · ${period.label}`
                  )}
                </span>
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
                  <span className="font-normal">{date.moved}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
