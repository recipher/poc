import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { type ReactNode, useId, useState } from "react";

import { amountText, type LeaveYearUnit } from "../../lib/policies";
import { mostStepYears, type Step, stepsFromRule } from "../../lib/steps";
import { heldInMinutes } from "../../lib/unit-facts";
import { AmountInput, FormError } from "./dialog-parts";
import { givenOf, typedOf } from "./dialog-values";

/**
 * Fills a list of Steps in from a rule, "1 more every 2 years, from 3
 * years, up to 25 days", over a Type's own `allowance` in `unit`: a link
 * that opens the rule's fields, which hand the Steps it writes to `onFill`
 * and close. The rule itself is kept nowhere.
 */
export function StepsRule({
  allowance,
  unit,
  replaces,
  onFill,
}: {
  allowance: number;
  unit: LeaveYearUnit;
  /** Whether there are Steps that it would replace. */
  replaces: boolean;
  onFill: (steps: Step[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return open ? (
    <RuleFields
      allowance={allowance}
      unit={unit}
      replaces={replaces}
      onFill={(steps) => {
        onFill(steps);
        setOpen(false);
      }}
      onCancel={() => setOpen(false)}
    />
  ) : (
    <button
      type="button"
      className="self-start rounded text-xs underline"
      onClick={() => setOpen(true)}
    >
      Fill in from a rule, such as 1 more every 2 years
    </button>
  );
}

/** The fields of `StepsRule`, starting from 1 more every year where it's in days. */
function RuleFields({
  allowance,
  unit,
  replaces,
  onFill,
  onCancel,
}: {
  allowance: number;
  unit: LeaveYearUnit;
  replaces: boolean;
  onFill: (steps: Step[]) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const inDays = (amount: number) =>
    typedOf(heldInMinutes(unit) ? undefined : amount, unit);
  const [more, setMore] = useState(() => inDays(1));
  const [every, setEvery] = useState("1");
  const [from, setFrom] = useState("1");
  const [upTo, setUpTo] = useState(() => inDays(allowance + 5));
  const [refused, setRefused] = useState(false);
  const fill = () => {
    const steps = stepsFromRule(allowance, {
      more: givenOf(more, unit) ?? Number.NaN,
      everyYears: Number(every),
      fromYears: Number(from),
      upTo: givenOf(upTo, unit) ?? Number.NaN,
    });
    if (steps.length > 0) onFill(steps);
    else setRefused(true);
  };
  const said = (text: ReactNode) => (
    <span className="text-muted-foreground">{text}</span>
  );
  return (
    <div
      role="group"
      aria-label="Rule"
      aria-describedby={`${id}-hint`}
      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
      onKeyDown={(event) => {
        // Enter in a field fills the Steps in, rather than save them.
        if (
          event.key !== "Enter" ||
          !(event.target instanceof HTMLInputElement)
        ) {
          return;
        }
        event.preventDefault();
        fill();
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <AmountInput
          name="ruleMore"
          label="How much more"
          unit={unit}
          typed={more}
          onChange={setMore}
        />
        {said("more every")}
        <Years label="Every how many years" value={every} onChange={setEvery} />
        {said("years, from")}
        <Years label="From how many years" value={from} onChange={setFrom} />
        {said("years, up to")}
        <AmountInput
          name="ruleUpTo"
          label="Up to"
          unit={unit}
          typed={upTo}
          onChange={setUpTo}
        />
        {!heldInMinutes(unit) && said("days")}
      </div>
      <FormError>
        {refused
          ? `That gives no Steps. Give more than 0, in whole years from 1 to ${mostStepYears}, up to more than the ${amountText(allowance, unit)} before them.`
          : undefined}
      </FormError>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={fill}>
          {replaces ? "Replace the Steps" : "Fill in the Steps"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Only the Steps are kept, not the rule: change any of them after.
      </p>
    </div>
  );
}

/** A whole number of years, 1 to `mostStepYears`. */
const Years = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <Input
    type="number"
    aria-label={label}
    min={1}
    max={mostStepYears}
    className="w-16"
    value={value}
    onChange={(event) => onChange(event.target.value)}
  />
);
