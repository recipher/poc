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

/**
 * An Account's Holidays tab (ADR 0063), modelled on the Holidays App's page,
 * as Entities' Legal Entity's is: Add a closure, if `editable`, then the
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
        <ul aria-label="Holidays" className="flex flex-col gap-1">
          {days.map((day) => (
            <li
              key={`${day.kind} ${day.date}`}
              className="flex items-baseline gap-3 rounded-md px-3 py-2"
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
 * A row's content: its date, its name, if it has one, then a Holiday's
 * Observed date and whether it's worked, or a Closure's badge, and, if
 * `editable`, the button that changes it.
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
          <span
            className={
              day.worked
                ? "min-w-0 flex-1 font-medium text-muted-foreground line-through"
                : "min-w-0 flex-1 font-medium"
            }
          >
            {day.name}
          </span>
          {day.observed && (
            <span className="shrink-0 text-xs text-muted-foreground">
              Observed {dayAndMonth(day.observed)}
            </span>
          )}
          {day.worked && <Badge variant="outline">Worked</Badge>}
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
          <span className="min-w-0 flex-1 text-sm text-muted-foreground">
            No Holiday on this date
          </span>
          <Badge variant="outline">Worked</Badge>
          {editable && <DayButton intent="restore" date={day.date} />}
        </>
      )}
      {day.kind === "closure" && (
        <>
          <span className="min-w-0 flex-1 font-medium">{day.name}</span>
          <Badge variant="outline">Closure</Badge>
          {editable && <DayButton intent="remove" date={day.date} />}
        </>
      )}
    </>
  );
}

/**
 * A row's Remove or Restore: each quick to undo by the other, or by adding
 * the Closure again, so none asks. Named for its Holiday, if it has one,
 * else by its date.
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
    `${intent === "remove" ? "closure" : "holiday"} on ${formatDate(date)}`;
  return (
    <Form method="post" className="self-center">
      <input type="hidden" name="date" value={date} />
      {holiday && <input type="hidden" name="holiday" value={holiday} />}
      <Button
        type="submit"
        name="intent"
        value={intent}
        variant="ghost"
        size="sm"
        aria-label={`${restores ? "Restore" : "Remove"} ${what}`}
      >
        {restores ? (
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
        ) : (
          <XMarkIcon aria-hidden className="size-4" />
        )}
        {restores ? "Restore" : "Remove"}
      </Button>
    </Form>
  );
}

/** Add a closure: a date, past ones included, and an optional name. */
function AddClosure() {
  return (
    <Form
      method="post"
      aria-label="Add a closure"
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
