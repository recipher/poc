import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";

/**
 * An amount in hours and minutes, signed alike, each a field named
 * `${name}Hours` and `${name}Minutes` (`hours` and `minutes` without a
 * name), in a group with its error.
 */
export function HoursAndMinutes({
  legend,
  name = "",
  hours: [hours, setHours],
  minutes: [minutes, setMinutes],
  hint,
  error,
}: {
  legend: string;
  name?: string;
  hours: [string, (value: string) => void];
  minutes: [string, (value: string) => void];
  hint: string;
  error: string | undefined;
}) {
  const id = useId();
  const help = `${id}-help`;
  const fieldName = (part: "Hours" | "Minutes") =>
    name === "" ? part.toLowerCase() : `${name}${part}`;
  const field = (
    part: "Hours" | "Minutes",
    value: string,
    setValue: (value: string) => void,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-${part}`}>{part}</Label>
      <Input
        id={`${id}-${part}`}
        name={fieldName(part)}
        type="number"
        step={1}
        className="w-24"
        aria-describedby={help}
        {...(error ? { "aria-invalid": true } : {})}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </div>
  );
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend
        className={cn(
          "mb-1.5 text-sm font-medium",
          error && "text-destructive",
        )}
      >
        {legend}
      </legend>
      <div className="flex gap-3">
        {field("Hours", hours, setHours)}
        {field("Minutes", minutes, setMinutes)}
      </div>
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
    </fieldset>
  );
}
