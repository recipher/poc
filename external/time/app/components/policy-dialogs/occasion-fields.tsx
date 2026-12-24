import { FormField } from "@poc/ui/components/form-field";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import {
  caseCountText,
  casesValues,
  occasionAmountValues,
  type OccasionCase,
  oneAmountOf,
  type OneAmountSetting,
} from "../../lib/cases";
import { tickClass } from "../../lib/dialog-form";
import { occasionLessThan, occasionProRateExample } from "../../lib/occasions";
import {
  countsEveryDay,
  type FullTimeWeek,
  type OccasionSetting,
  type OccasionUnit,
} from "../../lib/policies";
import { DeadlineFields } from "./deadline-fields";
import { deadlineTyped, typedDeadlineOf } from "./deadline-values";
import { AmountInput, Suggestion } from "./dialog-parts";
import { amountOf, typedOf, type Typed } from "./dialog-values";

/** Where one amount starts from after a list: nothing said yet. */
const noAmount = { allowance: null, deadline: null, mostBlocks: null };

/**
 * The settings of a Type counted per Occasion (ADR 0103), its unit chosen
 * above them: one amount, or a list of Cases, which its own dialog sets
 * and this keeps (`listed`); one amount's Allowance or no fixed amount; its Deadline and most Blocks
 * (`DeadlineFields`); and, but in weeks or calendar
 * days, whether it's pro-rated, with an
 * example. Where the layer above counts it per
 * Occasion too and this gives less, a note says how, never a refusal.
 */
export function OccasionFields({
  unit,
  byCase,
  onByCase,
  listed,
  initial,
  blank = false,
  values,
  errors,
  above,
  suggestion,
  fullTimeWeek,
  standardDay,
}: {
  unit: OccasionUnit;
  /** Whether it's given by Case, from a list, or one amount for all. */
  byCase: boolean;
  onByCase: (byCase: boolean) => void;
  /** The Cases it keeps, set in their own dialog, once it has any. */
  listed: readonly OccasionCase[] | undefined;
  initial: OccasionSetting;
  /** Whether its Allowance starts blank, to be said in `unit`. */
  blank?: boolean;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  /** The layer above's per-Occasion setting, and its name, if it has one. */
  above: { name: string; setting: OneAmountSetting } | undefined;
  /** The Allowance converted from the layer above's, where it's in another unit. */
  suggestion?: { amount: number; note: string };
  /** What the pro-rating example is worked against, as in the Type dialog. */
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
}) {
  const id = useId();
  const one = oneAmountOf(initial)?.gives;
  const starts = one ?? noAmount;
  const isBlank = blank || !one;
  const [noFixedAmount, setNoFixedAmount] = useState(
    values
      ? values.noFixedAmount !== undefined
      : !isBlank && starts.allowance === null,
  );
  const [allowance, setAllowance] = useState<Typed>(
    values
      ? {
          value: values.occasionAllowance ?? "",
          minutes: values.occasionAllowanceMinutes ?? "",
        }
      : typedOf(isBlank ? null : starts.allowance, unit),
  );
  const [proRate, setProRate] = useState(
    values ? values.proRate !== undefined : initial.proRate,
  );
  const [deadline, setDeadline] = useState(() =>
    typedDeadlineOf(values, starts),
  );
  const amount = amountOf(allowance, unit);
  const given =
    (allowance.value.trim() !== "" || allowance.minutes.trim() !== "") &&
    Number.isFinite(amount)
      ? amount
      : undefined;
  // An Allowance still to be given, or in another unit, isn't compared.
  const compared = !noFixedAmount && above?.setting.unit === unit;
  const less =
    above && !byCase
      ? occasionLessThan(
          {
            allowance: compared ? (given ?? null) : null,
            ...deadlineTyped(deadline),
          },
          above.setting.gives,
          unit,
        )
      : [];

  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Allowance</legend>
        {(
          [
            ["one", "One amount", "The same whatever the Occasion"],
            [
              "cases",
              "A list of Cases",
              "Set in the Cases row, each with its own amount",
            ],
          ] as const
        ).map(([value, label, hint]) => (
          <label key={value} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="occasionGives"
              value={value}
              className={cn(tickClass, "mt-0.5")}
              checked={byCase === (value === "cases")}
              aria-describedby={`${id}-${value}`}
              onChange={() => onByCase(value === "cases")}
            />
            <span>
              {label}
              <span
                id={`${id}-${value}`}
                className="block text-xs text-muted-foreground"
              >
                {hint}
              </span>
            </span>
          </label>
        ))}
        {byCase && listed && (
          <p className="text-xs text-muted-foreground">
            Keeps its {caseCountText(listed.length)}.
          </p>
        )}
        {byCase && errors.cases && (
          <p className="text-xs font-medium text-destructive">{errors.cases}</p>
        )}
      </fieldset>
      {byCase && listed && (
        <input
          type="hidden"
          name="cases"
          value={
            casesValues(
              listed.map((kept) => ({
                name: kept.name,
                ...occasionAmountValues(kept, unit),
              })),
            ).cases
          }
        />
      )}
      {!byCase && !noFixedAmount && (
        <div className="flex flex-col gap-1">
          <FormField
            name="occasionAllowance"
            id={`${id}-allowance`}
            label="Allowance"
            hint={
              unit === "weeks"
                ? "Whole weeks an Occasion; 0 for none"
                : unit === "calendarDays"
                  ? "Whole calendar days an Occasion; 0 for none"
                  : unit === "hours"
                    ? "Hours and minutes an Occasion; 0 for none"
                    : "Days an Occasion, in half days; 0 for none"
            }
            error={errors.occasionAllowance}
          >
            {(control) => (
              <AmountInput
                control={control}
                name="occasionAllowance"
                label="Allowance"
                unit={unit}
                typed={allowance}
                onChange={setAllowance}
              />
            )}
          </FormField>
          {suggestion && (
            <Suggestion
              unit={unit}
              suggestion={suggestion}
              onUse={(amount) => setAllowance(typedOf(amount, unit))}
            />
          )}
        </div>
      )}
      {!byCase && (
        <label className="-mt-2 flex h-7 items-center gap-2">
          <input
            type="checkbox"
            name="noFixedAmount"
            className={tickClass}
            checked={noFixedAmount}
            onChange={(event) => setNoFixedAmount(event.target.checked)}
          />
          No fixed amount
        </label>
      )}
      {!byCase && (
        <DeadlineFields
          typed={deadline}
          onChange={setDeadline}
          errors={errors}
        />
      )}
      {countsEveryDay(unit) ? (
        <p className="text-xs text-muted-foreground">
          Never pro-rated: every calendar day counts, so a part-timer’s days off
          are in it already.
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="proRate"
              className={tickClass}
              checked={proRate}
              onChange={(event) => setProRate(event.target.checked)}
            />
            Pro-rate by Working pattern, up as well as down
          </label>
          <p className="pl-6 text-xs text-muted-foreground">
            {occasionProRateExample({
              proRate,
              allowance: byCase || noFixedAmount ? undefined : given,
              unit,
              fullTimeWeek,
              standardDay,
            })}
          </p>
        </div>
      )}
      {less.length > 0 && above && (
        <p className="text-xs font-medium text-amber-700">
          Less than {above.name} gives: {less.join("; ")}. Allowed, but is it
          meant?
        </p>
      )}
    </>
  );
}
