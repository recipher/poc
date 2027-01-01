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
  amountText,
  carryOverExpiryMonths,
  type CarryOverRule,
  type LeaveYearUnit,
  mostCarriedMonths,
  type Tier,
  unitWord,
  unlimited,
} from "../../lib/policies";
import { monthsText } from "../../lib/days";
import { carryOverExample } from "../../lib/carry-over-example";
import { AmountInput, type FieldOf, Suggestion } from "./dialog-parts";
import { amountOf, typedOf, type Typed } from "./dialog-values";
import { Tick } from "./tick";

export function CarryOverFields({
  initial,
  values,
  field,
  allowance,
  unit,
  blankCap = false,
  suggestion,
}: {
  initial: CarryOverRule;
  values: Record<string, string> | undefined;
  field: FieldOf;
  allowance: number;
  unit: LeaveYearUnit;
  blankCap?: boolean;
  suggestion?: { amount: number; note: string };
}) {
  const id = useId();
  const [first, initialSecond] = initial.tiers;
  const capLabel = {
    days: "Most days carried over",
    hours: "Most carried over",
    calendarDays: "Most days carried over",
  }[unit];
  const capHint = {
    days: "In half days, from 0.5",
    hours: "Hours and minutes",
    calendarDays: "In whole calendar days, from 1",
  }[unit];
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
            typeof first.cap === "number"
              ? first.cap
              : { days: 5, hours: 5 * 60, calendarDays: 5 }[unit],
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
      <Tick name="carriesOver" checked={carries} onTick={setCarries}>
        Unused {unitWord(unit)} carry over
      </Tick>
      {carries && (
        <Tick name="carryOverNoLimit" checked={noLimit} onTick={setNoLimit}>
          No limit
        </Tick>
      )}
      {carries && (
        <div className="flex flex-wrap items-start gap-3">
          {!noLimit && (
            <div className="flex flex-col gap-1">
              <FormField
                {...field("carryOverCap")}
                label={capLabel}
                hint={capHint}
              >
                {(control) => (
                  <AmountInput
                    control={control}
                    name="carryOverCap"
                    label={capLabel}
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
            {...field("carryOverExpiry")}
            label="Carried days last"
            value={expiry}
            onChange={setExpiry}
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
          <Tick
            name="secondTierNoLimit"
            aria-label="No limit in the second Tier"
            checked={secondNoLimit}
            onTick={setSecondNoLimit}
          >
            No limit
          </Tick>
          <div className="flex flex-wrap items-start gap-3">
            {!secondNoLimit && (
              <FormField
                {...field("secondTierCap")}
                label={`${capLabel} in the second Tier`}
                hint={capHint}
              >
                {(control) => (
                  <AmountInput
                    control={control}
                    name="secondTierCap"
                    label={`${capLabel} in the second Tier`}
                    unit={unit}
                    typed={secondCap}
                    onChange={setSecondCap}
                  />
                )}
              </FormField>
            )}
            <ExpirySelect
              {...field("secondTierExpiry")}
              label="Second Tier’s days last"
              value={secondExpiry}
              onChange={setSecondExpiry}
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
        <p className="text-xs font-medium text-warning-text">
          More than the Allowance of {amountText(allowance, unit)}: allowed, but
          is it meant?
        </p>
      )}
      <Tick name="deficitCarries" checked={deficit} onTick={setDeficit}>
        A deficit carries over too
      </Tick>
      <p className="text-xs text-muted-foreground">
        {carryOverExample(rule, unit)}
      </p>
    </fieldset>
  );
}

/** How long a Tier's days last: for good, or 1 to 60 months. */
const ExpirySelect = ({
  value,
  onChange,
  ...field
}: ReturnType<FieldOf> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <FormField {...field}>
    {(control) => (
      <>
        <input type="hidden" name={field.name} value={value} />
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...control} className="w-40">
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
      </>
    )}
  </FormField>
);
