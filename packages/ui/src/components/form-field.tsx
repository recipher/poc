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
 * aren't about one field go in an `Alert` above the form.
 *
 * Pass `group` when it holds a `RadioGroup` or several inputs, which a `<label>`
 * can't name: its `control` then carries the label as `aria-labelledby`. For
 * several inputs, that goes on a `role="group"` around them, and the rest on the
 * first, each with a name of its own.
 */
export function FormField({
  name,
  id,
  label,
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
  const labelClass = cn(error && "text-critical-text");
  return (
    <div data-field={name} className="flex flex-col gap-1.5">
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
          "min-h-4 text-xs",
          error ? "font-medium text-critical-text" : "text-muted-foreground",
        )}
      >
        {error ?? hint}
      </p>
    </div>
  );
}
