import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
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
import { regionName } from "@poc/ui/lib/regions";
import { Form, useNavigate } from "react-router";

import type { PartyDay, PartyHolidays } from "../data/party-holidays.server";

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
 * A Party's Holidays tab (ADR 0063), modelled on the Holidays App's page:
 * Add a closure, if `editable`, then the year chooser, of `years`, which
 * goes to `yearTo` the year chosen, then the year's Holidays and Closures
 * in date order, each Closure with Remove if `editable`, or, for a
 * Country-year the Copy doesn't hold yet, that there are none yet, above
 * any Closures. Its forms post `intent` `add` (a `date` and an optional
 * `name`) or `remove` (a `date`) to the page's own action.
 */
export function PartyHolidaysTab({
  holidays,
  years,
  editable,
  yearTo,
}: {
  holidays: PartyHolidays;
  years: readonly number[];
  editable: boolean;
  yearTo: (year: number) => string;
}) {
  const navigate = useNavigate();
  const { country, year, held, days } = holidays;
  return (
    <div className="flex flex-col gap-4">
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
              key={`${day.kind} ${day.date} ${day.kind === "holiday" ? day.name : ""}`}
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
    </div>
  );
}

/**
 * A row's content: its date, its name, if it has one, then a Holiday's
 * Observed date and Region, or a Closure's badge and, if `editable`, its
 * Remove.
 */
function DayRow({ day, editable }: { day: PartyDay; editable: boolean }) {
  return (
    <>
      <time
        dateTime={day.date}
        className="w-14 shrink-0 text-sm text-muted-foreground"
      >
        {dayAndMonth(day.date)}
      </time>
      <span className="min-w-0 flex-1 font-medium">{day.name}</span>
      {day.kind === "holiday" ? (
        <>
          {day.observed && (
            <span className="shrink-0 text-xs text-muted-foreground">
              Observed {dayAndMonth(day.observed)}
            </span>
          )}
          {day.region && (
            <span className="shrink-0 text-xs text-muted-foreground">
              {regionName(day.region)}
            </span>
          )}
        </>
      ) : (
        <>
          <Badge variant="outline">Closure</Badge>
          {editable && <RemoveClosure date={day.date} />}
        </>
      )}
    </>
  );
}

/** A Closure's Remove: quick to undo by adding it again, so it doesn't ask. */
function RemoveClosure({ date }: { date: string }) {
  return (
    <Form method="post" className="self-center">
      <input type="hidden" name="date" value={date} />
      <Button
        type="submit"
        name="intent"
        value="remove"
        variant="ghost"
        size="sm"
        aria-label={`Remove closure on ${formatDate(date)}`}
      >
        <XMarkIcon aria-hidden className="size-4" />
        Remove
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
