import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

import {
  carryOverExample,
  carryOverExpiryMonths,
  monthsText,
  type CarryOverRule,
  amountText,
  type DayUnit,
  unlimited,
} from "../../lib/policies";
import { tickClass } from "../../lib/dialog-form";
import { AmountInput, Suggestion } from "./dialog-parts";
import { amountOf, typedOf, type Typed } from "./dialog-values";

/**
 * The Carry-over section of a Type's settings, shown while it counts: the
 * most days that carry over, no limit, or none, how long they last, only
 * when they carry,
 * and whether a deficit carries over, with a sentence saying what the rule
 * does. A cap above the `allowance` draws a note, never a refusal.
 */
export function CarryOverFields({
  initial,
  values,
  errors,
  allowance,
  unit,
  blankCap = false,
  suggestion,
}: {
  initial: CarryOverRule;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  /** The Allowance typed, in `unit`. */
  allowance: number;
  unit: DayUnit;
  /** Whether it carries over with its cap blank, to be said in `unit`. */
  blankCap?: boolean;
  /** The cap converted from the layer above's, where it's in another unit. */
  suggestion?: { amount: number; note: string };
}) {
  const id = useId();
  const hours = unit === "hours";
  const [carries, setCarries] = useState(
    values
      ? values.carriesOver !== undefined
      : blankCap || initial.cap !== null,
  );
  const [noLimit, setNoLimit] = useState(
    values
      ? values.carryOverNoLimit !== undefined
      : !blankCap && initial.cap === unlimited,
  );
  const [typedCap, setTypedCap] = useState<Typed>(
    values
      ? {
          value: values.carryOverCap ?? "",
          minutes: values.carryOverCapMinutes ?? "",
        }
      : blankCap
        ? typedOf(null, unit)
        : typedOf(
            typeof initial.cap === "number" ? initial.cap : hours ? 5 * 60 : 5,
            unit,
          ),
  );
  const [expiry, setExpiry] = useState(
    values?.carryOverExpiry ??
      (initial.expiryMonths === null ? "never" : String(initial.expiryMonths)),
  );
  const [deficit, setDeficit] = useState(
    values ? values.deficitCarries !== undefined : initial.deficitCarries,
  );
  const capDays = amountOf(typedCap, unit);
  const capShown =
    (typedCap.value.trim() !== "" || typedCap.minutes.trim() !== "") &&
    Number.isFinite(capDays);
  const rule: CarryOverRule = {
    cap: !carries ? null : noLimit ? unlimited : capShown ? capDays : null,
    expiryMonths: carries && expiry !== "never" ? Number(expiry) : null,
    deficitCarries: deficit,
    protectedBy: initial.protectedBy,
  };
  const legend = `${id}-legend`;
  return (
    <fieldset aria-labelledby={legend} className="flex flex-col gap-3">
      <legend id={legend} className="mb-1 text-sm font-medium">
        Carry-over
      </legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="carriesOver"
          className={tickClass}
          checked={carries}
          onChange={(event) => setCarries(event.target.checked)}
        />
        Unused {hours ? "hours" : "days"} carry over
      </label>
      {carries && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="carryOverNoLimit"
            className={tickClass}
            checked={noLimit}
            onChange={(event) => setNoLimit(event.target.checked)}
          />
          No limit
        </label>
      )}
      {carries && (
        <div className="flex flex-wrap items-start gap-3">
          {!noLimit && (
            <div className="flex flex-col gap-1">
              <FormField
                name="carryOverCap"
                id={`${id}-cap`}
                label={hours ? "Most carried over" : "Most days carried over"}
                hint={hours ? "Hours and minutes" : "In half days, from 0.5"}
                error={errors.carryOverCap}
              >
                {(control) => (
                  <AmountInput
                    control={control}
                    name="carryOverCap"
                    label={
                      hours ? "Most carried over" : "Most days carried over"
                    }
                    unit={unit}
                    typed={typedCap}
                    onChange={setTypedCap}
                  />
                )}
              </FormField>
              {suggestion && (
                <Suggestion
                  unit={unit}
                  suggestion={suggestion}
                  withNote={false}
                  onUse={(amount) => setTypedCap(typedOf(amount, unit))}
                />
              )}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${id}-expiry`}
              className="text-sm leading-none font-medium"
            >
              Carried days last
            </label>
            <input type="hidden" name="carryOverExpiry" value={expiry} />
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id={`${id}-expiry`} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">For good</SelectItem>
                {carryOverExpiryMonths.map((months) => (
                  <SelectItem key={months} value={String(months)}>
                    For {monthsText(months)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.carryOverExpiry && (
              <p className="text-xs font-medium text-destructive">
                {errors.carryOverExpiry}
              </p>
            )}
          </div>
        </div>
      )}
      {carries && !noLimit && capShown && capDays > allowance && (
        <p className="text-xs font-medium text-amber-700">
          More than the Allowance of {amountText(allowance, unit)}: allowed, but
          is it meant?
        </p>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="deficitCarries"
          className={tickClass}
          checked={deficit}
          onChange={(event) => setDeficit(event.target.checked)}
        />
        A deficit carries over too
      </label>
      <p className="text-xs text-muted-foreground">
        {carryOverExample(rule, unit)}
      </p>
    </fieldset>
  );
}
