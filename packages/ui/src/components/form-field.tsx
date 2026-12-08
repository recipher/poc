import type { ReactNode } from "react";

import { cn } from "cn";
import { Label } from "./label";

/** What a `FormField` gives its control, to label and describe it. */
export type FieldControl = {
  id: string;
  "aria-describedby": string;
  "aria-invalid"?: true;
};

type FormFieldProps = {
  /** The form field's name, which the control submits. */
  name: string;
  /** The control's id. */
  id: string;
  label: string;
  /** A line of help under the control, or nothing. */
  hint?: string;
  /** What's wrong with it, shown in place of the hint. */
  error?: string;
  className?: string;
  /** The control, given its id and description. */
  children: (control: FieldControl) => ReactNode;
};

/**
 * Labels a control, with a line of help under it that an error replaces, so
 * nothing moves when one shows. The line keeps its space even with no hint.
 */
export function FormField({
  name,
  id,
  label,
  hint,
  error,
  className,
  children,
}: FormFieldProps) {
  const help = `${id}-help`;
  return (
    <div data-field={name} className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className={cn(error && "text-destructive")}>
        {label}
      </Label>
      {children({
        id,
        "aria-describedby": help,
        ...(error && { "aria-invalid": true }),
      })}
      <p
        id={help}
        aria-live="polite"
        className={cn(
          "min-h-4 text-xs",
          error ? "font-medium text-destructive" : "text-muted-foreground",
        )}
      >
        {error ?? hint}
      </p>
    </div>
  );
}
