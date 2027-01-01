import type { ReactNode } from "react";

import { cn } from "cn";
import { Label } from "./label";

export type FieldControl = {
  id: string;
  "aria-describedby": string;
  "aria-invalid"?: true;
};

export type GroupControl = FieldControl & { "aria-labelledby": string };

type FormFieldProps = {
  name: string;
  id: string;
  label: string;
  hiddenLabel?: boolean;
  hint?: string;
  error?: string;
} & (
  | { group?: false; children: (control: FieldControl) => ReactNode }
  | { group: true; children: (control: GroupControl) => ReactNode }
);

/**
 * One field of a form: its label, its control, and a line beneath for a hint or,
 * in its place, an error. The line's space is always held, so nothing moves when an
 * error shows. Spread `control` onto the input, which ties the label and line to it:
 *
 *     <FormField {...checks.field("name")} label="Name" hint="As on the contract">
 *       {(control) => <Input {...control} name="name" required />}
 *     </FormField>
 *
 * `checks` is `useInlineChecks`, which decides when each error shows. Errors that
 * aren't about one field go in an `Alert` above its buttons.
 *
 * Pass `group` when it holds a `RadioGroup` or several inputs, which a `<label>`
 * can't name: its `control` then carries the label as `aria-labelledby`. For
 * several inputs, that goes on a `role="group"` around them, and the rest on the
 * first, each with a name of its own.
 *
 * `hiddenLabel` leaves the label to screen readers, for one line of a list, such as
 * a length of service and what it gives, whose own words say what it is. No line is
 * held beneath it then, so that the list stays close.
 */
export function FormField({
  name,
  id,
  label,
  hiddenLabel = false,
  hint,
  error,
  ...field
}: FormFieldProps) {
  const help = `${id}-help`;
  const labelId = `${id}-label`;
  const control: FieldControl = {
    id,
    "aria-describedby": help,
    ...(error && { "aria-invalid": true }),
  };
  const labelClass = cn(
    error && "text-critical-text",
    hiddenLabel && "sr-only",
  );
  return (
    <div
      data-field={name}
      // `relative` keeps a hidden label inside whatever scrolls around it.
      className={cn("flex flex-col gap-1.5", hiddenLabel && "relative")}
    >
      {field.group ? (
        <Label asChild className={labelClass}>
          <span id={labelId}>{label}</span>
        </Label>
      ) : (
        <Label htmlFor={id} className={labelClass}>
          {label}
        </Label>
      )}
      {field.group
        ? field.children({ ...control, "aria-labelledby": labelId })
        : field.children(control)}
      <p
        id={help}
        aria-live="polite"
        className={cn(
          // Out of the way, not `hidden`, so that the error it's given is announced.
          hiddenLabel ? "empty:absolute" : "min-h-4",
          "text-xs",
          error ? "font-medium text-critical-text" : "text-muted-foreground",
        )}
      >
        {error ?? hint}
      </p>
    </div>
  );
}
