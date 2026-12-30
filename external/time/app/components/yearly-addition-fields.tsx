import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Textarea } from "@poc/ui/components/textarea";
import { type ReactNode, useId } from "react";

import type { LeaveYearBounds } from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";
import { amountText, type LeaveYearUnit } from "../lib/policies";
import { countsEveryDay, heldInMinutes, partsOfOne } from "../lib/unit-facts";
import type { useYearlyFields } from "../lib/yearly-addition-form";
import { noEnd } from "../lib/yearly-additions";
import { HoursAndMinutes } from "./hours-and-minutes";

const yearOptions = (years: readonly LeaveYearBounds[]) =>
  years.map((bounds) => (
    <option key={bounds.start} value={bounds.start}>
      {leaveYearDatesText(bounds)}
    </option>
  ));

/** The amount, first and last Leave years, and reason of one, given or changed. */
export function YearlyFields({
  workerName,
  unit,
  firstYears,
  lastYears,
  fields: { typed, set },
  errors,
}: {
  workerName: string;
  unit: LeaveYearUnit;
  firstYears: readonly LeaveYearBounds[];
  lastYears: readonly LeaveYearBounds[];
  fields: ReturnType<typeof useYearlyFields>;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
  const everyDay = countsEveryDay(unit);
  return (
    <>
      {heldInMinutes(unit) ? (
        <HoursAndMinutes
          legend="Amount a Leave year"
          hours={[typed.hours, set("hours")]}
          minutes={[typed.minutes, set("minutes")]}
          hint="Added to the Allowance"
          error={errors.hours}
        />
      ) : (
        <FormField
          name="days"
          id={`${id}-days`}
          label={everyDay ? "Calendar days a Leave year" : "Days a Leave year"}
          hint={`Added to the Allowance, in ${everyDay ? "whole calendar" : "half"} days`}
          error={errors.days}
        >
          {(control) => (
            <Input
              {...control}
              name="days"
              type="number"
              min={0}
              step={1 / partsOfOne(unit)}
              className="w-32"
              value={typed.days}
              onChange={(event) => set("days")(event.target.value)}
            />
          )}
        </FormField>
      )}
      <FormField
        name="firstYear"
        id={`${id}-first`}
        label="First Leave year"
        hint="It counts for the whole of it, even one that has started"
        error={errors.firstYear}
      >
        {(control) => (
          <select
            {...control}
            name="firstYear"
            className={selectClass}
            value={typed.firstYear}
            onChange={(event) => set("firstYear")(event.target.value)}
          >
            {yearOptions(firstYears)}
          </select>
        )}
      </FormField>
      <FormField
        name="lastYear"
        id={`${id}-last`}
        label="Last Leave year"
        hint="It stops by itself when this one ends"
        error={errors.lastYear}
      >
        {(control) => (
          <select
            {...control}
            name="lastYear"
            className={selectClass}
            value={typed.lastYear}
            onChange={(event) => set("lastYear")(event.target.value)}
          >
            <option value="">Choose one, or no end</option>
            <option value={noEnd}>No end</option>
            {yearOptions(lastYears)}
          </select>
        )}
      </FormField>
      <FormField
        name="reason"
        id={`${id}-reason`}
        label="Reason"
        hint={`${workerName} reads it. Don’t name a child or a health condition: “Extra days by law” is enough`}
        error={errors.reason}
      >
        {(control) => (
          <Textarea
            {...control}
            name="reason"
            value={typed.reason}
            onChange={(event) => set("reason")(event.target.value)}
          />
        )}
      </FormField>
    </>
  );
}

const selectClass =
  "h-9 w-full rounded-md border bg-transparent px-3 text-sm aria-invalid:border-destructive";

/** A Leave year's Entitlement, and what it would come to. */
export function YearSoFar({
  label,
  days,
  unit,
  after,
  children,
}: {
  label: string;
  days: number;
  unit: LeaveYearUnit;
  after: number | undefined;
  children?: ReactNode;
}) {
  return (
    <li className="py-1.5">
      <span className="flex items-baseline justify-between gap-4">
        <span>{label}</span>
        <span className="text-right whitespace-nowrap tabular-nums">
          <span>{amountText(days, unit)}</span>
          {after !== undefined && (
            <>
              {" "}
              →{" "}
              <strong className="font-medium">{amountText(after, unit)}</strong>
            </>
          )}
        </span>
      </span>
      {children}
    </li>
  );
}
