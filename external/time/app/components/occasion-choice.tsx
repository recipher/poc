import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { DatePicker } from "@poc/ui/components/date-picker";
import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";

import {
  occasionFiguresOf,
  occasionLineText,
  type OccasionReader,
  sameDateText,
  whatForOf,
} from "../lib/occasion-figures";
import {
  type FixedOccasionSetting,
  isSameAgain,
  type OccasionShown,
  whatForText,
} from "../lib/occasions";
import { newOccasionChoice, type TimeOffField } from "../lib/time-off-forms";
import { Field } from "./time-off-form";

/**
 * What Time off of a Type counted per Occasion is for (ADR 0103), never
 * said in that word: with `occasions` of the Type here already, "Is it for
 * something already here?", each by its Case and date, what it counts and
 * what's left for the `worker`, or something new, with nothing chosen until
 * the User does. Something new says which of the Cases in `fresh`, where
 * there are any, in their order and none picked, even of one; takes its
 * day, blank to begin with; says who will see it; and points out one here
 * with the same Case and date. Sent as `occasion`, `occasionCase` and
 * `occasionDate`.
 */
export function WhatItsFor({
  occasions,
  worker,
  fresh,
  which,
  onWhich,
  caseName,
  onCaseName,
  date,
  onDate,
  errors,
  recordingFor,
}: {
  occasions: readonly OccasionShown[];
  /** What each one's figures are read by. */
  worker: OccasionReader;
  /** What a new one would fix: its Type's Cases, or its one amount. */
  fresh: readonly FixedOccasionSetting[];
  /** The one chosen, `newOccasionChoice`, or "" for none yet. */
  which: string;
  onWhich: (which: string) => void;
  /** The Case chosen for a new one, or "" for none yet. */
  caseName: string;
  onCaseName: (caseName: string) => void;
  date: string;
  onDate: (date: string) => void;
  errors: Partial<Record<TimeOffField, string>>;
  recordingFor?: string | undefined;
}) {
  const id = useId();
  const isNew = occasions.length === 0 || which === newOccasionChoice;
  const names = fresh.flatMap(({ caseName }) =>
    caseName === undefined ? [] : [caseName],
  );
  // One no longer listed is one to choose afresh.
  const picked = names.includes(caseName) ? caseName : "";
  const what = { date, ...(picked && { caseName: picked }) };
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
              label: whatForText(whatForOf(occasion)),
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
          {names.length > 0 && (
            <CaseField
              id={`${id}-case`}
              names={names}
              picked={picked}
              onPick={onCaseName}
              error={errors.occasionCase}
            />
          )}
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
          {(names.length === 0 || picked) &&
            occasions.some((one) => isSameAgain(whatForOf(one), what)) && (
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

/**
 * "What is it for?": the Cases in `names`, in their order, sent as
 * `occasionCase`, and with none `picked`, "Choose", or `unpicked`.
 */
export function CaseField({
  id,
  names,
  picked,
  onPick,
  unpicked = "Choose",
  error,
}: {
  id: string;
  names: readonly string[];
  picked: string;
  onPick: (caseName: string) => void;
  unpicked?: string | undefined;
  error: string | undefined;
}) {
  return (
    <Field id={id} label="What is it for?" error={error}>
      <input type="hidden" name="occasionCase" value={picked} />
      <Select value={picked} onValueChange={onPick}>
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={error ? true : undefined}
        >
          <SelectValue placeholder={unpicked} />
        </SelectTrigger>
        <SelectContent>
          {names.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
