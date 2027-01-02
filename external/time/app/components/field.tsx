import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useId } from "react";

import { mostReasonCharacters } from "../lib/time-off-forms";

/** A choice of one, as radio buttons under its label, `inRow` where they're short. */
export function Choice<T extends string>({
  name,
  label,
  value,
  onChange,
  options,
  inRow = false,
  hint,
  error,
}: {
  name: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly {
    value: T;
    label: ReactNode;
    hint?: ReactNode;
  }[];
  inRow?: boolean;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <FormField
      name={name}
      id={id}
      group
      label={label}
      {...(hint && { hint })}
      {...(error && { error })}
    >
      {(control) => (
        <RadioGroup
          {...control}
          name={name}
          value={value}
          onValueChange={(chosen) => onChange(chosen as T)}
          className={cn(inRow && "flex-row flex-wrap")}
        >
          {options.map(({ value, label, hint }) => (
            <RadioGroupItem key={value} value={value} hint={hint}>
              {label}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      )}
    </FormField>
  );
}

/** Half days: one day's, where it's `oneDay`, or else where a range starts and ends. */
export function HalfDays({
  oneDay,
  half: [half, setHalf],
  from: [from, setFrom],
  to: [to, setTo],
}: {
  oneDay: boolean;
  half: [string, (half: string) => void];
  from: [string, (from: string) => void];
  to: [string, (to: string) => void];
}) {
  return oneDay ? (
    <Choice
      name="half"
      label="Half days"
      inRow
      value={half}
      onChange={setHalf}
      options={[
        { value: "all", label: "All day" },
        { value: "morning", label: "Morning" },
        { value: "afternoon", label: "Afternoon" },
      ]}
    />
  ) : (
    <div className="grid gap-x-3 sm:grid-cols-2">
      <Starts value={from} onChange={setFrom} />
      <Ends value={to} onChange={setTo} />
    </div>
  );
}

interface EndProps {
  value: string;
  error?: string | undefined;
  onChange: (value: string) => void;
}

/** Where a range's first day starts. */
export const Starts = (props: EndProps) => (
  <Choice
    {...props}
    name="from"
    label="Starts"
    options={[
      { value: "morning", label: "From the morning" },
      { value: "afternoon", label: "From the afternoon" },
    ]}
  />
);

/** Where a range's last day ends. */
export const Ends = (props: EndProps) => (
  <Choice
    {...props}
    name="to"
    label="Ends"
    options={[
      { value: "end", label: "To the end of the day" },
      { value: "midday", label: "To midday" },
    ]}
  />
);

/** A reason to type for a decision on Time off, sent as `reason`. */
export function ReasonField({
  label,
  hint,
  error,
  ...box
}: {
  label: string;
  hint: string;
  error?: string | undefined;
  required?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <FormField
      name="reason"
      id={id}
      label={label}
      hint={hint}
      {...(error && { error })}
    >
      {(control) => (
        <Textarea
          {...control}
          name="reason"
          rows={2}
          maxLength={mostReasonCharacters}
          {...box}
        />
      )}
    </FormField>
  );
}
