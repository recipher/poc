import {
  ArrowUturnLeftIcon,
  PlusIcon,
  TrashIcon,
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

/** A Worked or Closure badge, in amber, as the Apps' other warnings are. */
const amberBadge =
  "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200";

/** Grey at rest, darkening on hover, with no background. */
const dayButtonClass =
  "text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent";

/**
 * A Party's Holidays tab (ADR 0063), modelled on the Holidays App's page:
 * Add a Closure, if `editable`, then the year chooser, of `years`, which
 * goes to `yearTo` the year chosen, then the year's Holidays, Closures and
 * Worked Holidays with no Holiday in date order, or, for a Country-year
 * the Copy doesn't hold yet, that there are none yet, above any Closures.
 * If `editable`, a Closure has Remove, a Holiday Remove or, once worked,
 * Restore, and a Worked Holiday with no Holiday Restore. Its forms post
 * to the page's own action: `intent` `add` (a `date` and an optional
 * `name`) or `remove` (a `date`) of a Closure, or, with `day` `holiday`,
 * `remove` or `restore` (a `date`) of a Holiday, adding or deleting the
 * Worked Holiday on its Observed date, or else its date.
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
        <ul aria-label="Holidays" className="flex flex-col">
          {days.map((day) => (
            <li
              key={`${day.kind} ${day.date} ${day.kind === "holiday" ? day.name : ""}`}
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
    </div>
  );
}

/**
 * A row's content: its date, its name, if it has one, with a Holiday's
 * Worked badge if the Party works it, or a Closure's badge, and under it a
 * Holiday's Observed date and Region; or, for a Worked Holiday with no
 * Holiday, that there's none, and its Worked badge. Each, if `editable`,
 * with its Remove or Restore, shown on the row's hover or focus.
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
      {day.kind === "holiday" ? (
        <>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{day.name}</span>
              {day.worked && (
                <Badge variant="outline" className={amberBadge}>
                  Worked
                </Badge>
              )}
            </span>
            {(day.observed ?? day.region) && (
              <span className="text-xs text-muted-foreground">
                {[
                  day.observed && `Observed ${dayAndMonth(day.observed)}`,
                  day.region && regionName(day.region),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </div>
          {editable && (
            <DayButton
              intent={day.worked ? "restore" : "remove"}
              day="holiday"
              date={day.observed ?? day.date}
            />
          )}
        </>
      ) : day.kind === "closure" ? (
        <>
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {day.name && <span className="font-medium">{day.name}</span>}
            <Badge variant="outline" className={amberBadge}>
              Closure
            </Badge>
          </span>
          {editable && (
            <DayButton intent="remove" day="closure" date={day.date} />
          )}
        </>
      ) : (
        <>
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="text-muted-foreground italic">
              No Holiday on this date
            </span>
            <Badge variant="outline" className={amberBadge}>
              Worked
            </Badge>
          </span>
          {editable && (
            <DayButton intent="restore" day="holiday" date={day.date} />
          )}
        </>
      )}
    </>
  );
}

/**
 * A row's Remove or Restore, of the Closure or the Holiday, by the Worked
 * Holiday's date, on `date`: quick to undo, so it doesn't ask. An icon
 * alone, named by its label, shown while its row is hovered or focused.
 */
function DayButton({
  intent,
  day,
  date,
}: {
  intent: "remove" | "restore";
  day: "closure" | "holiday";
  date: string;
}) {
  const Icon = intent === "remove" ? TrashIcon : ArrowUturnLeftIcon;
  const label = `${intent === "remove" ? "Remove" : "Restore"} ${day === "closure" ? "Closure" : "Holiday"} on ${formatDate(date)}`;
  return (
    <Form
      method="post"
      className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
    >
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="date" value={date} />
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
        <Icon aria-hidden className="size-4" />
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
