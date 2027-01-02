import type { FieldControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";

import { amountText } from "../../lib/policies";
import type { Typed } from "./dialog-values";
import { inText } from "../../lib/place-names";
import { heldInMinutes, partsOfOne, type Unit } from "../../lib/unit-facts";

/** What a form's `useInlineChecks` gives the `FormField` of each of its fields. */
export type FieldOf = (name: string) => {
  name: string;
  id: string;
  error: string | undefined;
};

export const LessThanNote = ({
  name,
  less,
}: {
  name: string;
  less: readonly string[];
}) =>
  less.length > 0 && (
    <p className="text-xs font-medium text-warning-text">
      Less than {inText(name)} gives: {less.join("; ")}. Allowed, but is it
      meant?
    </p>
  );

/** An amount in `unit`. `inGroup` where its field's label is a group's, so it says its own. */
export function AmountInput({
  control,
  inGroup = false,
  name,
  label,
  unit,
  typed,
  onChange,
}: {
  control?: Partial<FieldControl>;
  inGroup?: boolean;
  name: string;
  label: string;
  unit: Unit;
  typed: Typed;
  onChange: (typed: Typed) => void;
}) {
  if (!heldInMinutes(unit)) {
    return (
      <Input
        {...control}
        name={name}
        type="number"
        {...((inGroup || !control?.id) && { "aria-label": label })}
        min={0}
        step={1 / partsOfOne(unit)}
        className="w-24"
        value={typed.value}
        onChange={(event) => onChange({ ...typed, value: event.target.value })}
      />
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Input
        {...control}
        name={name}
        type="number"
        aria-label={`${label}, hours`}
        min={0}
        className="w-20"
        value={typed.value}
        onChange={(event) => onChange({ ...typed, value: event.target.value })}
      />
      <span className="text-sm text-muted-foreground">h</span>
      <Input
        name={`${name}Minutes`}
        type="number"
        aria-label={`${label}, minutes`}
        aria-describedby={control?.["aria-describedby"]}
        aria-invalid={control?.["aria-invalid"]}
        min={0}
        max={59}
        className="w-16"
        value={typed.minutes}
        onChange={(event) =>
          onChange({ ...typed, minutes: event.target.value })
        }
      />
      <span className="text-sm text-muted-foreground">m</span>
    </span>
  );
}

export function Suggestion({
  unit,
  suggestion,
  onUse,
  withNote = true,
}: {
  unit: Unit;
  suggestion: { amount: number; note: string };
  onUse: (amount: number) => void;
  withNote?: boolean;
}) {
  return (
    <button
      type="button"
      className="self-start text-left text-xs underline"
      onClick={() => onUse(suggestion.amount)}
    >
      Use {amountText(suggestion.amount, unit)}
      {withNote && ` (${suggestion.note})`}
    </button>
  );
}
