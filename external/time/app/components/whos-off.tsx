import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { Link } from "react-router";

import { addDays, datesNamed } from "../lib/days";
import { stateNames } from "../lib/time-off";
import { categoryColour } from "../lib/type-colours";
import {
  allWeekApart,
  type OffToday,
  type ShownDayOff,
  type WhosOff,
} from "../lib/whos-off";

type Day = WhosOff["weeks"][number][number];

/** On a Worker in Team's list: that they're off today, and for what. */
export const OffTodayLine = ({ off }: { off: OffToday }) => (
  <span className="flex items-center gap-1.5">
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        categoryColour(off.colour).solid,
      )}
    />
    <span className="min-w-0">Off today · {off.typeName}</span>
  </span>
);

/**
 * Someone off on a day, opening their page in Team: their name over the Type
 * beside its colour, and in words whether it's a Half day or only Requested.
 * `large` is a row to tap, as wide as a phone.
 */
function OffPerson({
  off,
  search,
  large = false,
}: {
  off: ShownDayOff;
  search: string;
  large?: boolean;
}) {
  const requested = off.state === "requested";
  const colour = categoryColour(off.colour);
  const half = off.half && `Half day, ${off.half}`;
  return (
    <li className="min-w-0">
      <Link
        to={{ pathname: `/team/${off.workerId}`, search }}
        aria-label={`${off.workerName}: ${off.typeName} (${stateNames[off.state]})${
          half ? `, ${half}` : ""
        }`}
        className={cn(
          "group/person flex min-w-0 flex-col rounded-sm focus-visible:outline-2 focus-visible:outline-ring",
          large
            ? "gap-0.5 px-6 py-3 -outline-offset-2 hover:bg-muted/60"
            : "outline-offset-2",
        )}
      >
        <span
          className={cn(
            "text-sm font-medium wrap-anywhere",
            !large && "group-hover/person:underline",
          )}
        >
          {off.workerName}
        </span>
        <span
          className={cn(
            "flex items-baseline gap-1.5 text-xs text-muted-foreground",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              requested
                ? cn(colour.pale, "border border-dashed")
                : colour.solid,
            )}
          />
          <span className="min-w-0 wrap-anywhere">
            {[off.typeName, half, requested && stateNames.requested]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </Link>
    </li>
  );
}

const nobodyOff = "Nobody off";

/** The day's date, marked where it's today. */
const DayName = ({ date, today }: { date: string; today: string }) => (
  <span className={cn(date === today && "day-today")}>
    {formatDate(date, { weekday: true, year: false })}
  </span>
);

/** Those off on a day, or all week, as `label` says. */
const People = ({
  label,
  off,
  ...props
}: {
  label: string;
  off: readonly ShownDayOff[];
  search: string;
  large?: boolean;
  className?: string;
}) => (
  <ul aria-label={label} className={props.className}>
    {off.map((one) => (
      <OffPerson
        key={`${one.workerId}:${one.typeName}:${one.half}`}
        off={one}
        search={props.search}
        large={props.large}
      />
    ))}
  </ul>
);

/** Each week's heading, in `WhosOff`'s order. */
const weekTitles = [
  "Last week",
  "This week",
  "Next week",
  "The week after next",
];
const thisWeek = 1;

/**
 * Who's off beside Team's list: last week to the week after next, Monday to
 * Friday, a column a day, each name opening their page with Team's `search`.
 */
export function WhosOffRegion({
  whosOff: { weeks, today },
  search,
}: {
  whosOff: WhosOff;
  search: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-lg font-semibold">
        Who’s off
      </h2>
      <div className="@container flex flex-col gap-6">
        {weeks.map((days, index) => (
          <div key={days[0]!.date} className="flex flex-col gap-3">
            <h3 className="font-semibold">{weekTitles[index]}</h3>
            <div className="grid grid-cols-1 gap-4 @xl:grid-cols-5">
              {days.map((day) => (
                <div key={day.date} className="flex min-w-0 flex-col gap-1.5">
                  <h4
                    aria-current={day.date === today ? "date" : undefined}
                    className="border-b pb-1 text-sm font-medium"
                  >
                    <DayName date={day.date} today={today} />
                  </h4>
                  {day.off.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{nobodyOff}</p>
                  ) : (
                    <People
                      label={formatDate(day.date, {
                        weekday: true,
                        year: false,
                      })}
                      off={day.off}
                      search={search}
                      className="flex flex-col gap-2"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Who's off in place of Team's list, on a phone: one week at a time, this week
 * first. Those off all week come first, once, then its days as rows. This week
 * starts from today, so that it's the first day in view, with the days before it
 * after the rest. At a weekend today is a day of its own, above them all, so that
 * the count of who's off today is explained.
 */
export function WhosOffByWeek({
  whosOff: { weeks, weekend, today },
  search,
}: {
  whosOff: WhosOff;
  search: string;
}) {
  const id = useId();
  const [shown, setShown] = useState(thisWeek);
  const { allWeek, days } = allWeekApart(weeks[shown]!);
  const weekendToday = shown === thisWeek ? weekend : null;
  const dates = days.map(({ date }) => date);
  const from = weekendToday ? days.length : Math.max(0, dates.indexOf(today));
  const earlier = days.slice(0, from);
  const daysOf = (days: readonly Day[]) =>
    days.map((day) => (
      <PhoneDay
        key={day.date}
        day={day}
        today={today}
        nobody={allWeek.length > 0 ? "Nobody else off" : nobodyOff}
        search={search}
      />
    ));
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <WeekStep
          Icon={ChevronLeftIcon}
          label="Previous week"
          disabled={shown === 0}
          onClick={() => setShown(shown - 1)}
        />
        <div aria-live="polite" className="text-center">
          <h2 id={id} className="text-sm font-semibold">
            <span className="sr-only">Who’s off: </span>
            {weekTitles[shown]}
          </h2>
          <p className="text-xs text-muted-foreground">
            {datesNamed(
              weekendToday
                ? [...dates, addDays(dates[4]!, 1), addDays(dates[4]!, 2)]
                : dates,
            )}
          </p>
        </div>
        <WeekStep
          Icon={ChevronRightIcon}
          label="Next week"
          disabled={shown === weeks.length - 1}
          onClick={() => setShown(shown + 1)}
        />
      </div>
      {weekendToday && (
        <PhoneDay
          day={weekendToday}
          today={today}
          nobody={nobodyOff}
          search={search}
        />
      )}
      {allWeek.length > 0 && (
        <>
          <h3 className={phoneHeading}>All week</h3>
          <PhonePeople label="All week" off={allWeek} search={search} />
        </>
      )}
      {daysOf(days.slice(from))}
      {earlier.length > 0 && (
        <>
          <p className="border-b px-6 pt-6 pb-2 text-sm font-medium">
            Earlier this week
          </p>
          {daysOf(earlier)}
        </>
      )}
    </section>
  );
}

const WeekStep = ({
  Icon,
  label,
  ...button
}: {
  Icon: typeof ChevronLeftIcon;
  label: string;
  disabled: boolean;
  onClick: () => void;
}) => (
  <Button variant="ghost" size="icon" aria-label={label} {...button}>
    <Icon aria-hidden className="size-4" />
  </Button>
);

const phoneHeading =
  "flex items-baseline gap-2 border-b bg-muted/50 px-6 py-1.5 text-sm font-medium";

const PhonePeople = (props: {
  label: string;
  off: readonly ShownDayOff[];
  search: string;
}) => <People {...props} large className="divide-y border-b" />;

/** A day's people, or `nobody`, in words, on one line with its date. */
function PhoneDay({
  day: { date, off },
  today,
  nobody,
  search,
}: {
  day: Day;
  today: string;
  nobody: string;
  search: string;
}) {
  const empty = off.length === 0;
  return (
    <>
      <h3
        aria-current={date === today ? "date" : undefined}
        className={cn(
          phoneHeading,
          empty && "bg-transparent py-3 font-normal text-muted-foreground",
        )}
      >
        <DayName date={date} today={today} />
        {empty && ` ${nobody}`}
      </h3>
      {!empty && (
        <PhonePeople
          label={formatDate(date, { weekday: true, year: false })}
          off={off}
          search={search}
        />
      )}
    </>
  );
}
