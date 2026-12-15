import { DatePicker } from "@poc/ui/components/date-picker";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";

import {
  actualDateName,
  type ArrivalKind,
  type ArrivalShown,
  arrivalText,
  mostChildren,
} from "../lib/arrivals";
import { newArrivalChoice, type TimeOffField } from "../lib/time-off-forms";
import { Choice, Field } from "./time-off-form";

import type { ArrivalDraft } from "../lib/time-off-forms";

/**
 * "Which Arrival?": the Worker's Arrivals, one no longer shown with a word
 * that choosing it shows it again, or "A new one". Sent as `arrival`.
 */
export function WhichArrival({
  arrivals,
  value,
  onChange,
  error,
}: {
  arrivals: readonly ArrivalShown[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
}) {
  const options: [id: string, label: string, note?: string][] = [
    ...arrivals.map((arrival): [string, string, string?] => [
      arrival.id,
      arrivalText(arrival),
      arrival.shown
        ? undefined
        : "All its leave was declined or cancelled. Choosing it shows it again.",
    ]),
    [newArrivalChoice, "A new one"],
  ];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Which Arrival?</legend>
      {options.map(([id, label, note]) => (
        <label
          key={id}
          className={cn(
            "flex cursor-pointer gap-2 rounded-md border px-3 py-2 text-sm",
            value === id && "border-primary bg-muted/50",
          )}
        >
          <input
            type="radio"
            name="arrival"
            value={id}
            checked={value === id}
            onChange={() => onChange(id)}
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
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * An Arrival's kind, expected date and how many children, a new one's or
 * one being put right; with `actualMax`, its actual date too, which may
 * be cleared, up to that day.
 */
export function NewArrivalFields({
  id,
  value,
  onChange,
  errors,
  actualMax,
}: {
  id: string;
  value: ArrivalDraft;
  onChange: (value: ArrivalDraft) => void;
  errors: Partial<Record<TimeOffField, string>>;
  actualMax?: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Choice
        name="kind"
        legend="What is it?"
        value={value.kind}
        onChange={(kind) => onChange({ ...value, kind: kind as ArrivalKind })}
        options={[
          // The kind in the body's size, what it covers in the control's.
          ["birth", <span className="text-sm">Birth</span>],
          [
            "placement",
            <>
              <span className="text-sm">Placement</span> (adoption or fostering
              to adopt)
            </>,
          ],
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          id={`${id}-expected`}
          label={value.kind === "birth" ? "Due date" : "Expected date"}
          error={errors.expectedDate}
        >
          <DatePicker
            id={`${id}-expected`}
            name="expectedDate"
            value={value.expectedDate}
            onValueChange={(expectedDate) =>
              onChange({ ...value, expectedDate })
            }
            required
            aria-invalid={errors.expectedDate ? true : undefined}
          />
        </Field>
        <Field
          id={`${id}-children`}
          label="How many children"
          error={errors.children}
        >
          <Input
            id={`${id}-children`}
            name="children"
            type="number"
            min={1}
            max={mostChildren}
            value={value.children}
            onChange={(event) =>
              onChange({ ...value, children: event.target.value })
            }
            aria-invalid={errors.children ? true : undefined}
          />
        </Field>
        {actualMax !== undefined && (
          <Field
            id={`${id}-actual`}
            label={actualDateName(value.kind)}
            error={errors.actualDate}
          >
            <DatePicker
              id={`${id}-actual`}
              name="actualDate"
              value={value.actualDate}
              max={actualMax}
              placeholder="Not yet"
              onValueChange={(actualDate) => onChange({ ...value, actualDate })}
              aria-invalid={errors.actualDate ? true : undefined}
            />
          </Field>
        )}
      </div>
    </div>
  );
}

/**
 * Who will see a new Arrival, said before it's sent: the Worker's
 * Approvers, and nobody else.
 */
export function WhoSees({ recordingFor }: { recordingFor?: string }) {
  return (
    <p className="rounded-md bg-muted/60 p-2 text-xs">
      {recordingFor === undefined
        ? "All your Approvers will see this Arrival: its kind, dates and how many children. That’s your Account Owner and Workforce managers, and our Administrators. Nobody else will."
        : `${recordingFor} and all their Approvers will see this Arrival: its kind, dates and how many children. Nobody else will.`}
    </p>
  );
}
