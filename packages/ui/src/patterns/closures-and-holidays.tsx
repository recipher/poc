import {
  ArrowUturnLeftIcon,
  PlusIcon,
  TrashIcon,
} from "@heroicons/react/16/solid";
import * as React from "react";

import { Badge } from "../components/badge";
import { Button } from "../components/button";
import { DatePicker } from "../components/date-picker";
import { FormField } from "../components/form-field";
import { Input } from "../components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import { type FieldErrors, useInlineChecks } from "../hooks/use-inline-checks";
import type { AppFormProps } from "../lib/app-form";
import { checkClosure, type ClosureField, closureFields } from "../lib/closure";
import { type Country, countryName } from "../lib/countries";
import { formatDate } from "../lib/date";
import { aroundControl, focusNearest } from "../lib/focus";
import { regionName } from "../lib/regions";

/** One row, by its ISO date. */
export type OwnDay =
  | {
      kind: "holiday";
      name: string;
      date: string;
      /** The day it's taken, where that isn't its date. */
      observed?: string | null;
      /** The code of the Region that keeps it, where only one does. */
      region?: string | null;
      /** Whether there's a Worked Holiday on the day it's taken. */
      worked: boolean;
    }
  /** A Worked Holiday where no Holiday is taken, as when its Holiday has moved. */
  | { kind: "workedHoliday"; date: string }
  | { kind: "closure"; date: string; name: string | null };

export interface EditingDays {
  /** From when a change is sent until the page shows it, or why not. */
  saving: boolean;
  /** How many Closures have been added here: the form starts again after each. */
  added: number;
  /** What the server refused about a Closure being added. */
  invalid?: {
    errors: FieldErrors<ClosureField>;
    values: Record<string, string>;
  };
  renderForm: (props: AppFormProps) => React.ReactElement;
}

/**
 * The Closures and Worked Holidays of whatever keeps its own, such as an Account or
 * a Legal Entity, among its Country's Holidays for one year, and where they're
 * edited. To show a year as a calendar, draw one in the App with the kinds of day in
 * `globals.css`.
 *
 * Give `editing` only to a User who may change them. Its `renderForm` draws the App's
 * own form, once for the Closure being added and once for each row's button, and must
 * pass on every prop it's given. In a React Router App that's a `<Form
 * method="post">`, and `useEditingDays` has `saving` and `added`. Each submits:
 *
 * - `day`, `closure` or `holiday`, and its `date`: for a Holiday, the day it's taken
 * - `intent`: `add` a Closure, with its `name` or ""; `remove` a Closure, or a Holiday,
 *   which adds a Worked Holiday; or `restore` a Holiday, which takes that out again
 * - `holiday`, the Holiday's name where it has one, for the App's toast
 *
 * Refuse a Closure that can't be added through `invalid`, which shows beside its field,
 * and say how anything else went in a toast. None of them asks first, as each is quick
 * to undo.
 *
 * `held` is whether the Country's Holidays for the year are known. Leave a Holiday's
 * `region` out where there are no Regions to tell apart. `key` it by the record, as one
 * can follow another in a `ListAndDetail`. As a change is sent, focus goes to the whole
 * of it, then back to the button, or to the date to add another.
 */
export function ClosuresAndHolidays({
  country,
  year,
  years,
  onYearChange,
  held,
  days,
  editing,
}: {
  country: Country;
  year: number;
  /** The years to offer, `year` among them. */
  years: readonly number[];
  onYearChange: (year: number) => void;
  held: boolean;
  /** In date order. */
  days: readonly OwnDay[];
  editing?: EditingDays;
}) {
  const whole = React.useRef<HTMLDivElement>(null);
  const sent = React.useRef<{ around: HTMLElement[]; adds: boolean }>(
    undefined,
  );
  const saving = editing?.saving ?? false;
  const wasSaving = React.useRef(saving);
  React.useEffect(() => {
    if (wasSaving.current === saving) return;
    wasSaving.current = saving;
    if (!sent.current) return;
    const { around, adds } = sent.current;
    if (saving) {
      // Every button is disabled, which would leave focus nowhere.
      focusNearest(around);
      return;
    }
    sent.current = undefined;
    if (document.activeElement !== whole.current || !document.hasFocus())
      return;
    const back = adds
      ? whole.current?.querySelector<HTMLElement>("[data-field=date] button")
      : around[0];
    // A Closure taken out took its button with it.
    if (back?.isConnected) back.focus();
  }, [saving]);

  const noteSent = (event: React.FormEvent) => {
    const { submitter } = event.nativeEvent as SubmitEvent;
    sent.current = {
      around: aroundControl(submitter),
      adds: submitter?.getAttribute("value") === "add",
    };
  };

  return (
    <div
      ref={whole}
      role="group"
      aria-label="Closures and Holidays"
      tabIndex={-1}
      onSubmit={noteSent}
      className="flex flex-col gap-4 outline-none"
    >
      {editing && (
        <AddClosure
          key={editing.added}
          saving={saving}
          invalid={editing.invalid}
          renderForm={editing.renderForm}
        />
      )}
      <Select
        value={String(year)}
        onValueChange={(chosen) => onYearChange(Number(chosen))}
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
              key={keyOf(day)}
              className="flex items-center gap-3 rounded-md px-3 py-1 text-sm hover:bg-muted/50"
            >
              <time
                dateTime={day.date}
                className="w-14 shrink-0 text-muted-foreground"
              >
                {formatDate(day.date, { year: false })}
              </time>
              <What day={day} />
              {editing && (
                <DayButton
                  day={day}
                  saving={saving}
                  renderForm={editing.renderForm}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {held && days.length === 0 && (
        <p className="text-sm text-muted-foreground">No Holidays in {year}</p>
      )}
    </div>
  );
}

/** Two Regions can keep Holidays on one date. */
const keyOf = (day: OwnDay) =>
  day.kind === "holiday"
    ? `${day.date} ${day.name} ${day.region ?? ""}`
    : `${day.date} ${day.kind}`;

function What({ day }: { day: OwnDay }) {
  const details =
    day.kind === "holiday"
      ? [
          day.observed &&
            `Observed ${formatDate(day.observed, { year: false })}`,
          day.region && regionName(day.region),
        ].filter(Boolean)
      : [];
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {day.kind === "workedHoliday" ? (
          <span className="text-muted-foreground">No Holiday on this date</span>
        ) : (
          day.name && (
            <span className="min-w-0 font-medium wrap-anywhere">
              {day.name}
            </span>
          )
        )}
        {day.kind === "closure" ? (
          <Badge variant="outline">Closure</Badge>
        ) : (
          (day.kind === "workedHoliday" || day.worked) && (
            <Badge variant="outline">Worked</Badge>
          )
        )}
      </span>
      {details.length > 0 && (
        <span className="text-xs text-muted-foreground">
          {details.join(" · ")}
        </span>
      )}
    </div>
  );
}

function DayButton({
  day,
  saving,
  renderForm,
}: {
  day: OwnDay;
  saving: boolean;
  renderForm: EditingDays["renderForm"];
}) {
  const closure = day.kind === "closure";
  const holiday = day.kind === "holiday" ? day.name : undefined;
  // A Holiday is worked on the day it's taken.
  const date = (day.kind === "holiday" && day.observed) || day.date;
  const restores =
    day.kind === "workedHoliday" || (day.kind === "holiday" && day.worked);
  const Icon = restores ? ArrowUturnLeftIcon : TrashIcon;
  const label = `${restores ? "Restore" : "Remove"} ${
    holiday ?? `${closure ? "Closure" : "Holiday"} on ${formatDate(date)}`
  }`;
  return renderForm({
    children: (
      <>
        <input
          type="hidden"
          name="day"
          value={closure ? "closure" : "holiday"}
        />
        <input type="hidden" name="date" value={date} />
        {holiday && <input type="hidden" name="holiday" value={holiday} />}
        <Button
          type="submit"
          name="intent"
          value={restores ? "restore" : "remove"}
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground"
          aria-label={label}
          title={label}
          disabled={saving}
        >
          <Icon aria-hidden className="size-4" />
        </Button>
      </>
    ),
  });
}

function AddClosure({
  saving,
  invalid,
  renderForm,
}: Omit<EditingDays, "added">) {
  const checks = useInlineChecks({
    fields: closureFields,
    check: checkClosure,
    idPrefix: "closure",
    server: invalid,
  });
  return (
    <div className="@container">
      {renderForm({
        "aria-label": "Add a Closure",
        className: "flex flex-col gap-x-2 gap-y-1 @lg:flex-row @lg:items-start",
        ...checks.form,
        children: (
          <>
            <input type="hidden" name="day" value="closure" />
            <div className="@lg:w-44">
              <FormField {...checks.field("date")} label="Date">
                {(control) => (
                  <DatePicker
                    {...control}
                    name="date"
                    defaultValue={invalid?.values.date}
                    required
                    className="w-full"
                  />
                )}
              </FormField>
            </div>
            <div className="@lg:w-64">
              <FormField {...checks.field("name")} label="Name (optional)">
                {(control) => (
                  <Input
                    {...control}
                    name="name"
                    defaultValue={invalid?.values.name}
                    autoComplete="off"
                  />
                )}
              </FormField>
            </div>
            <Button
              type="submit"
              name="intent"
              value="add"
              variant="outline"
              className="self-start @lg:mt-5"
              disabled={saving}
            >
              <PlusIcon aria-hidden className="size-4" />
              Add Closure
            </Button>
          </>
        ),
      })}
    </div>
  );
}
