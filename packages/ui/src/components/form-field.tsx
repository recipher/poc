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
 * Reserves space for the hint/error line so layout doesn't shift when an error appears.
 *
 * Pass `group` when it holds a `RadioGroup`, which a `<label>` can't name: its
 * `control` then carries the label as `aria-labelledby`.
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
