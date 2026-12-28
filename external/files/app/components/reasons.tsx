import { useId } from "react";

/** One of several reasons, by its radio button, with none chosen beforehand. */
export function Reasons<Reason extends string>({
  legend,
  labels,
  value,
  onChange,
  disabled,
}: {
  legend: string;
  labels: Readonly<Record<Reason, string>>;
  value: Reason | undefined;
  onChange: (reason: Reason) => void;
  disabled: boolean;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">{legend}</legend>
      {(Object.keys(labels) as Reason[]).map((reason) => (
        <label key={reason} className="flex items-center gap-3">
          <input
            type="radio"
            name={name}
            className="accent-primary"
            checked={value === reason}
            onChange={() => onChange(reason)}
          />
          {labels[reason]}
        </label>
      ))}
    </fieldset>
  );
}
