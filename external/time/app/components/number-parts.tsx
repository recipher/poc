import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { Label } from "@poc/ui/components/label";
import { useId } from "react";

type Typed = [value: string, setValue: (value: string) => void];

/**
 * One setting typed as several numbers, each named above it, with one hint and
 * one error. Each keeps what's typed in state, as `typed`. Give `id` where the
 * form's `useInlineChecks` says it, to go to the first. `inputClassName` sets
 * how wide each is.
 */
export function NumberParts({
  id: givenId,
  legend,
  name,
  parts,
  hint,
  error,
  inputClassName = "w-24",
}: {
  id?: string;
  legend: string;
  name: string;
  parts: readonly {
    label: string;
    name: string;
    typed: Typed;
    step?: number;
    min?: number;
    max?: number;
  }[];
  hint: string;
  error: string | undefined;
  inputClassName?: string;
}) {
  const ownId = useId();
  return (
    <FormField
      name={name}
      id={givenId ?? ownId}
      group
      label={legend}
      hint={hint}
      {...(error && { error })}
    >
      {({ id, "aria-labelledby": labelledBy, ...control }) => (
        <div role="group" aria-labelledby={labelledBy} className="flex gap-3">
          {parts.map(
            ({ label, name, typed: [value, setValue], ...limits }, index) => {
              const inputId = index === 0 ? id : `${id}-${name}`;
              return (
                <div key={name} className="flex flex-col gap-1.5">
                  <Label htmlFor={inputId} className="font-normal">
                    {label}
                  </Label>
                  <Input
                    {...control}
                    id={inputId}
                    name={name}
                    type="number"
                    {...limits}
                    className={inputClassName}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                  />
                </div>
              );
            },
          )}
        </div>
      )}
    </FormField>
  );
}

interface PartsProps {
  legend: string;
  hint: string;
  error: string | undefined;
}

/** Sent as `hours` and `minutes`, or after `name`, as in `amountHours`. */
export function HoursAndMinutes({
  name = "",
  hours,
  minutes,
  ...field
}: PartsProps & { name?: string; hours: Typed; minutes: Typed }) {
  const named = (part: "Hours" | "Minutes") =>
    name === "" ? part.toLowerCase() : `${name}${part}`;
  return (
    <NumberParts
      {...field}
      name={name || "hours"}
      parts={[
        { label: "Hours", name: named("Hours"), typed: hours, step: 1 },
        { label: "Minutes", name: named("Minutes"), typed: minutes, step: 1 },
      ]}
    />
  );
}

/** Sent after `name`, as in `amountWeeks`. `step` is its days', whole unless given. */
export function WeeksAndDays({
  name,
  weeks,
  days,
  step = 1,
  ...field
}: PartsProps & { name: string; weeks?: Typed; days: Typed; step?: number }) {
  return (
    <NumberParts
      {...field}
      name={name}
      parts={[
        ...(weeks
          ? [{ label: "Weeks", name: `${name}Weeks`, typed: weeks, step: 1 }]
          : []),
        { label: "Days", name: `${name}Days`, typed: days, step },
      ]}
    />
  );
}
