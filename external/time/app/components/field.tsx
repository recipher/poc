import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useId } from "react";

import { mostReasonCharacters } from "../lib/time-off-forms";

/** A labelled field with its error beneath. */
export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** A choice of one, as radio buttons drawn as a segmented control. */
export function Choice({
  name,
  legend,
  value,
  onChange,
  options,
}: {
  name: string;
  legend: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: ReactNode][];
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="inline-flex flex-wrap rounded-md border p-0.5">
        {options.map(([option, label]) => (
          <label
            key={option}
            className={cn(
              // Centred both ways, so a one-line label sits level with
              // one that wraps.
              "flex flex-1 cursor-pointer items-center justify-center rounded px-2 py-1 text-center text-xs has-focus-visible:ring-2 has-focus-visible:ring-ring",
              value === option && "bg-primary text-primary-foreground",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {/* One flex item, so a label in parts still flows as text. */}
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** An Administrator's reason for an Approval override, sent as `reason`. */
export function ReasonField({
  label,
  workerName,
  error,
}: {
  label: string;
  workerName: string;
  error: string | undefined;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error}>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {workerName} will read it, as will everyone who sees the time off.
      </p>
      <Textarea
        id={id}
        name="reason"
        rows={2}
        maxLength={mostReasonCharacters}
        required
        aria-describedby={`${id}-hint`}
        aria-invalid={error ? true : undefined}
      />
    </Field>
  );
}
