import type { ReactNode } from "react";

import { cn } from "cn";
import { Label } from "./label";

export type FieldControl = {
  id: string;
  "aria-describedby": string;
  "aria-invalid"?: true;
};

type FormFieldProps = {
  name: string;
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: (control: FieldControl) => ReactNode;
};

/** Reserves space for the hint/error line so layout doesn't shift when an error appears. */
export function FormField({
  name,
  id,
  label,
  hint,
  error,
  children,
}: FormFieldProps) {
  const help = `${id}-help`;
  return (
    <div data-field={name} className="flex flex-col gap-1.5">
      <Label htmlFor={id} className={cn(error && "text-critical-text")}>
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
          error ? "font-medium text-critical-text" : "text-muted-foreground",
        )}
      >
        {error ?? hint}
      </p>
    </div>
  );
}
