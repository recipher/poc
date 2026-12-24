import { DatePicker } from "@poc/ui/components/date-picker";
import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";

import { shortDayText } from "../lib/days";
import {
  occasionFiguresOf,
  occasionLineText,
  type OccasionWorker,
  sameDateText,
} from "../lib/occasion-figures";
import type { OccasionShown } from "../lib/occasions";
import { newOccasionChoice, type TimeOffField } from "../lib/time-off-forms";
import { Field } from "./time-off-form";

/**
 * What Time off of a Type counted per Occasion is for (ADR 0103), never
 * said in that word: with `occasions` of the Type here already, "Is it for
 * something already here?", each by its date, what it counts and
 * what's left for the `worker`, or
 * something new, with nothing chosen until the User does. Something new
 * takes its day, blank to begin with, says who will see it, and points out
 * one here with the same date. Sent as `occasion` and `occasionDate`.
 */
export function WhatItsFor({
  occasions,
  worker,
  which,
  onWhich,
  date,
  onDate,
  errors,
  recordingFor,
}: {
  occasions: readonly OccasionShown[];
  /** What of the Worker each one's amount follows. */
  worker: OccasionWorker;
  /** The one chosen, `newOccasionChoice`, or "" for none yet. */
  which: string;
  onWhich: (which: string) => void;
  date: string;
  onDate: (date: string) => void;
  errors: Partial<Record<TimeOffField, string>>;
  recordingFor?: string | undefined;
}) {
  const id = useId();
  const isNew = occasions.length === 0 || which === newOccasionChoice;
  return (
    <>
      {occasions.length === 0 ? (
        <input type="hidden" name="occasion" value={newOccasionChoice} />
      ) : (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">
            Is it for something already here?
          </legend>
          {[
            ...occasions.map((occasion) => ({
              value: occasion.id,
              label: shortDayText(occasion.date),
              note: occasionLineText(occasionFiguresOf(occasion, worker)),
            })),
            {
              value: newOccasionChoice,
              label: "No, something new",
              note: undefined,
            },
          ].map(({ value, label, note }) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer gap-2 rounded-md border px-3 py-2 text-sm",
                which === value && "border-primary bg-muted/50",
              )}
            >
              <input
                type="radio"
                name="occasion"
                value={value}
                checked={which === value}
                onChange={() => onWhich(value)}
              />
              <span>
                {label}
                {note && (
                  <span className="block text-xs text-muted-foreground">
                    {note}
                  </span>
                )}
              </span>
            </label>
          ))}
          {errors.occasion && (
            <p className="text-sm text-destructive" role="alert">
              {errors.occasion}
            </p>
          )}
        </fieldset>
      )}
      {isNew && (
        <>
          <Field
            id={`${id}-date`}
            label="The day it happens or began"
            error={errors.occasionDate}
          >
            <DatePicker
              id={`${id}-date`}
              name="occasionDate"
              value={date}
              onValueChange={onDate}
              required
              aria-invalid={errors.occasionDate ? true : undefined}
            />
          </Field>
          {occasions.some((occasion) => occasion.date === date) && (
            <p
              role="status"
              className="text-sm font-medium text-amber-700 dark:text-amber-400"
            >
              {sameDateText}
            </p>
          )}
          <p className="rounded-md bg-muted/60 p-2 text-xs">
            {recordingFor === undefined
              ? "All your Approvers will see what this is for and its date. That’s your Account Owner and Workforce managers, and our Administrators. Nobody else will."
              : `${recordingFor} and all their Approvers will see what this is for and its date. Nobody else will.`}
          </p>
        </>
      )}
    </>
  );
}
