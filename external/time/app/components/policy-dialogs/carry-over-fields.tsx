import { Button } from "@poc/ui/components/button";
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
  carryOverExpiryMonths,
  mostCarriedMonths,
  type CarryOverRule,
  amountText,
  type DayUnit,
  type Tier,
  unlimited,
} from "../../lib/policies";
import { monthsText } from "../../lib/days";
import { carryOverExample } from "../../lib/carry-over-example";
import { tickClass } from "../../lib/dialog-form";
import { AmountInput, Suggestion } from "./dialog-parts";
import { amountOf, typedOf, type Typed } from "./dialog-values";

/**
 * The Carry-over section of a Type's settings, shown while it counts: the
 * most days that carry over, no limit, or none, how long they last, only
 * when they carry, and a second Tier, added and removed, with a cap and
 * expiry of its own (ADR 0088); and whether a deficit carries over, with
 * a sentence saying what the rule does. A cap above the `allowance` draws
 * a note, never a refusal.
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
  const [first, initialSecond] = initial.tiers;
  const [carries, setCarries] = useState(
    values ? values.carriesOver !== undefined : blankCap || first.cap !== null,
  );
  const [noLimit, setNoLimit] = useState(
    values
      ? values.carryOverNoLimit !== undefined
      : !blankCap && first.cap === unlimited,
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
            typeof first.cap === "number" ? first.cap : hours ? 5 * 60 : 5,
            unit,
          ),
  );
  const [expiry, setExpiry] = useState(
    values?.carryOverExpiry ??
      (first.expiryMonths === null ? "never" : String(first.expiryMonths)),
  );
  const [deficit, setDeficit] = useState(
    values ? values.deficitCarries !== undefined : initial.deficitCarries,
  );
  const [second, setSecond] = useState(
    values ? values.secondTier !== undefined : initialSecond !== undefined,
  );
  const [secondNoLimit, setSecondNoLimit] = useState(
    values
      ? values.secondTierNoLimit !== undefined
      : initialSecond?.cap === unlimited,
  );
  const [secondCap, setSecondCap] = useState<Typed>(
    values
      ? {
          value: values.secondTierCap ?? "",
          minutes: values.secondTierCapMinutes ?? "",
        }
      : typedOf(
          typeof initialSecond?.cap === "number" ? initialSecond.cap : null,
          unit,
        ),
  );
  const [secondExpiry, setSecondExpiry] = useState(
    values?.secondTierExpiry ??
      (initialSecond?.expiryMonths === null
        ? "never"
        : String(initialSecond?.expiryMonths ?? mostCarriedMonths)),
  );
  const secondCapAmount = amountOf(secondCap, unit);
  const secondTier: Tier = {
    cap: secondNoLimit
      ? unlimited
      : Number.isFinite(secondCapAmount) && secondCapAmount > 0
        ? secondCapAmount
        : null,
    expiryMonths: secondExpiry === "never" ? null : Number(secondExpiry),
  };
  const capDays = amountOf(typedCap, unit);
  const capShown =
    (typedCap.value.trim() !== "" || typedCap.minutes.trim() !== "") &&
    Number.isFinite(capDays);
  const firstTier: Tier = {
    cap: !carries ? null : noLimit ? unlimited : capShown ? capDays : null,
    expiryMonths: carries && expiry !== "never" ? Number(expiry) : null,
  };
  const rule: CarryOverRule = {
    tiers: carries && second ? [firstTier, secondTier] : [firstTier],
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
          <ExpirySelect
            id={`${id}-expiry`}
            name="carryOverExpiry"
            label="Carried days last"
            value={expiry}
            onChange={setExpiry}
            error={errors.carryOverExpiry}
          />
        </div>
      )}
      {carries && second && (
        <fieldset
          aria-label="Second Tier"
          className="flex flex-col gap-3 border-l-2 pl-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">
              Second Tier, filled first
            </span>
            <input type="hidden" name="secondTier" value="on" />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSecond(false)}
            >
              Remove
            </Button>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="secondTierNoLimit"
              aria-label="No limit in the second Tier"
              className={tickClass}
              checked={secondNoLimit}
              onChange={(event) => setSecondNoLimit(event.target.checked)}
            />
            No limit
          </label>
          <div className="flex flex-wrap items-start gap-3">
            {!secondNoLimit && (
              <FormField
                name="secondTierCap"
                id={`${id}-second-cap`}
                label={
                  hours
                    ? "Most carried over in the second Tier"
                    : "Most days carried over in the second Tier"
                }
                hint={hours ? "Hours and minutes" : "In half days, from 0.5"}
                error={errors.secondTierCap}
              >
                {(control) => (
                  <AmountInput
                    control={control}
                    name="secondTierCap"
                    label={
                      hours
                        ? "Most carried over in the second Tier"
                        : "Most days carried over in the second Tier"
                    }
                    unit={unit}
                    typed={secondCap}
                    onChange={setSecondCap}
                  />
                )}
              </FormField>
            )}
            <ExpirySelect
              id={`${id}-second-expiry`}
              name="secondTierExpiry"
              label="Second Tier’s days last"
              value={secondExpiry}
              onChange={setSecondExpiry}
              error={errors.secondTierExpiry}
            />
          </div>
        </fieldset>
      )}
      {carries && !second && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setSecond(true)}
        >
          Add a second Tier
        </Button>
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

/** How long a Tier's days last: for good, or 1 to 60 months. */
function ExpirySelect({
  id,
  name,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm leading-none font-medium">
        {label}
      </label>
      <input type="hidden" name={name} value={value} />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-40">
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
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
