import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Textarea } from "@poc/ui/components/textarea";
import { type ReactNode, useId } from "react";

import type { LeaveYearBounds } from "../lib/leave-year";
import { leaveYearDatesText } from "../lib/leave-year-names";
import { amountText, type LeaveYearUnit } from "../lib/policies";
import { countsEveryDay, heldInMinutes, partsOfOne } from "../lib/unit-facts";
import type { useYearlyFields } from "../lib/yearly-addition-form";
import { noEnd } from "../lib/yearly-additions";
import { HoursAndMinutes } from "./hours-and-minutes";

function YearField({
  name,
  id,
  label,
  hint,
  error,
  value,
  onChange,
  years,
  placeholder,
  children,
}: {
  name: string;
  id: string;
  label: string;
  hint: string;
  error: string | undefined;
  value: string;
  onChange: (value: string) => void;
  years: readonly LeaveYearBounds[];
  placeholder?: string;
  /** Choices before the Leave years. */
  children?: ReactNode;
}) {
  return (
    <FormField name={name} id={id} label={label} hint={hint} error={error}>
      {(control) => (
        <>
          <input type="hidden" name={name} value={value} />
          <Select value={value} onValueChange={onChange}>
            <SelectTrigger
              id={control.id}
              aria-describedby={control["aria-describedby"]}
              aria-invalid={control["aria-invalid"]}
              className="w-full"
            >
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {children}
              {years.map((bounds) => (
                <SelectItem key={bounds.start} value={bounds.start}>
                  {leaveYearDatesText(bounds)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      )}
    </FormField>
  );
}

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
      <YearField
        name="firstYear"
        id={`${id}-first`}
        label="First Leave year"
        hint="It counts for the whole of it, even one that has started"
        error={errors.firstYear}
        value={typed.firstYear}
        onChange={set("firstYear")}
        years={firstYears}
      />
      <YearField
        name="lastYear"
        id={`${id}-last`}
        label="Last Leave year"
        hint="It stops by itself when this one ends"
        error={errors.lastYear}
        value={typed.lastYear}
        onChange={set("lastYear")}
        years={lastYears}
        placeholder="Choose one, or no end"
      >
        <SelectItem value={noEnd}>No end</SelectItem>
      </YearField>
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
