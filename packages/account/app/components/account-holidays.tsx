import {
  ArrowUturnLeftIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countryName } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";
import { Form, useNavigate } from "react-router";

import type { AccountDay, AccountHolidays } from "../data/account-days.server";

const dayAndMonthFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/**
 * `2026-12-25` as `25 Dec`, for a list whose year is already shown, as the
 * Holidays App's lists show it.
 */
const dayAndMonth = (iso: string) =>
  dayAndMonthFormat.format(new Date(`${iso}T00:00:00Z`));

/** A Worked or Closure badge, in amber, as the Apps' other warnings are. */
const amberBadge =
  "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200";

/** Grey at rest, darkening on hover, with no background. */
const dayButtonClass =
  "text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent";

/**
 * An Account's Holidays tab (ADR 0063), modelled on the Holidays App's page,
 * as Entities' Legal Entity's is: Add a Closure, if `editable`, then the
 * year chooser, of `years`, which goes to `yearTo` the year chosen, then the
 * year's Holidays, Worked Holidays and Closures in date order, or, for a
 * Country-year the Copy doesn't hold yet, that there are none yet, above any
 * of its own. If `editable`, a Holiday has Remove, a Worked one Restore and
 * a Closure Remove. Its forms post an `intent` and a `date` to the page's
 * own action: `add` (with an optional `name`), `remove` a Closure, `work` a
 * Holiday (with its `holiday` name, for the toast) or `restore` one.
 */
export function AccountHolidaysTab({
  holidays,
  years,
  editable,
  yearTo,
}: {
  holidays: AccountHolidays;
  years: readonly number[];
  editable: boolean;
  yearTo: (year: number) => string;
}) {
  const navigate = useNavigate();
  const { country, year, held, days } = holidays;
  return (
    <section id="holidays" className="flex flex-col gap-4">
      {editable && (
        // Keyed by what's listed, so it's cleared once its Closure is.
        <AddClosure key={days.map(({ date }) => date).join()} />
      )}
      <Select
        value={String(year)}
        onValueChange={(picked) => void navigate(yearTo(Number(picked)))}
      >
        <SelectTrigger aria-label="Year" className="w-28">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((offered) => (
            <SelectItem key={offered} value={String(offered)}>
              {offered}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!held && (
        <p className="text-sm text-muted-foreground">
          No Holidays for {countryName(country)} {year} yet
        </p>
      )}
      {days.length > 0 && (
        <ul aria-label="Holidays" className="flex flex-col">
          {days.map((day) => (
            <li
              key={`${day.kind} ${day.date}`}
              className="group flex items-center gap-3 rounded-md px-3 py-1 hover:bg-muted/50"
            >
              <DayRow day={day} editable={editable} />
            </li>
          ))}
        </ul>
      )}
      {held && days.length === 0 && (
        <p className="text-sm text-muted-foreground">No Holidays in {year}.</p>
      )}
    </section>
  );
}

/**
 * A row's content: its date, its name, if it has one, with a Holiday's
 * Worked badge or a Closure's, and under it a Holiday's Observed date, and,
 * if `editable`, the button that changes it, shown on the row's hover or
 * focus.
 */
function DayRow({ day, editable }: { day: AccountDay; editable: boolean }) {
  return (
    <>
      <time
        dateTime={day.date}
        className="w-14 shrink-0 text-sm text-muted-foreground"
      >
        {dayAndMonth(day.date)}
      </time>
      {day.kind === "holiday" && (
        <>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-center gap-2">
              <span
                className={
                  day.worked
                    ? "font-medium text-muted-foreground line-through"
                    : "font-medium"
                }
              >
                {day.name}
              </span>
              {day.worked && (
                <Badge variant="outline" className={amberBadge}>
                  Worked
                </Badge>
              )}
            </span>
            {day.observed && (
              <span className="text-xs text-muted-foreground">
                Observed {dayAndMonth(day.observed)}
              </span>
            )}
          </div>
          {editable && (
            <DayButton
              intent={day.worked ? "restore" : "work"}
              // A Holiday is worked on the day it's taken.
              date={day.observed ?? day.date}
              holiday={day.name}
            />
          )}
        </>
      )}
      {day.kind === "workedHoliday" && (
        <>
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              No Holiday on this date
            </span>
            <Badge variant="outline" className={amberBadge}>
              Worked
            </Badge>
          </span>
          {editable && <DayButton intent="restore" date={day.date} />}
        </>
      )}
      {day.kind === "closure" && (
        <>
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {day.name && <span className="font-medium">{day.name}</span>}
            <Badge variant="outline" className={amberBadge}>
              Closure
            </Badge>
          </span>
          {editable && <DayButton intent="remove" date={day.date} />}
        </>
      )}
    </>
  );
}

/**
 * A row's Remove or Restore: each quick to undo by the other, or by adding
 * the Closure again, so none asks. Named for its Holiday, if it has one,
 * else by its date. An icon alone, named by its label, shown while its row
 * is hovered or focused.
 */
function DayButton({
  intent,
  date,
  holiday,
}: {
  intent: "remove" | "work" | "restore";
  date: string;
  holiday?: string;
}) {
  const restores = intent === "restore";
  const what =
    holiday ??
    `${intent === "remove" ? "Closure" : "Holiday"} on ${formatDate(date)}`;
  const label = `${restores ? "Restore" : "Remove"} ${what}`;
  return (
    <Form
      method="post"
      className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
    >
      <input type="hidden" name="date" value={date} />
      {holiday && <input type="hidden" name="holiday" value={holiday} />}
      <Button
        type="submit"
        name="intent"
        value={intent}
        variant="ghost"
        size="icon-sm"
        className={dayButtonClass}
        aria-label={label}
        title={label}
      >
        {restores ? (
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
        ) : (
          <XMarkIcon aria-hidden className="size-4" />
        )}
      </Button>
    </Form>
  );
}

/** Add a Closure: a date, past ones included, and an optional name. */
function AddClosure() {
  return (
    <Form
      method="post"
      aria-label="Add a Closure"
      className="flex flex-wrap items-center gap-2"
    >
      <input type="hidden" name="intent" value="add" />
      <DatePicker name="date" required aria-label="Date" className="w-44" />
      <Input
        name="name"
        aria-label="Name (optional)"
        placeholder="Name (optional)"
        className="w-64"
      />
      <Button type="submit" variant="outline">
        <PlusIcon aria-hidden className="size-4" />
        Add
      </Button>
    </Form>
  );
}
