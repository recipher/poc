import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { useState } from "react";

import type { DayCount } from "../../lib/day-counts";
import { givesLess } from "../../lib/case-differences";
import { caseCountText, type OccasionCase, oneAmountOf } from "../../lib/cases";
import { occasionProRateExample } from "../../lib/occasions";
import { proRatingLessThan } from "../../lib/pro-rating";
import type {
  FullTimeWeek,
  OccasionSetting,
  OccasionUnit,
} from "../../lib/policies";
import { countsEveryDay } from "../../lib/unit-facts";
import { DeadlineFields } from "./deadline-fields";
import { deadlineTyped, typedDeadlineOf } from "./deadline-values";
import {
  AmountInput,
  type FieldOf,
  LessThanNote,
  Suggestion,
} from "./dialog-parts";
import { givenOf, typedOf, type Typed } from "./dialog-values";
import { Tick } from "../tick";

const noAmount = { allowance: null, deadline: null, mostBlocks: null };

export function OccasionFields({
  unit,
  dayCount,
  byCase,
  onByCase,
  listed,
  initial,
  blank = false,
  values,
  field,
  above,
  suggestion,
  fullTimeWeek,
  standardDay,
  yearsScaleUp,
}: {
  unit: OccasionUnit;
  dayCount: DayCount;
  byCase: boolean;
  onByCase: (byCase: boolean) => void;
  listed: readonly OccasionCase[] | undefined;
  initial: OccasionSetting;
  blank?: boolean;
  values: Record<string, string> | undefined;
  field: FieldOf;
  above: { name: string; setting: OccasionSetting } | undefined;
  suggestion?: { amount: number; note: string };
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
  yearsScaleUp: boolean;
}) {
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
  const given = givenOf(allowance, unit);
  const less = above
    ? [
        ...(byCase
          ? []
          : givesLess(
              {
                unit,
                dayCount,
                gives: {
                  allowance: noFixedAmount ? null : given,
                  ...deadlineTyped(deadline),
                },
              },
              above.setting,
            )),
        ...(byCase || !noFixedAmount
          ? proRatingLessThan({ proRate, unit }, above.setting)
          : []),
      ]
    : [];

  return (
    <>
      <FormField
        {...field("cases")}
        group
        label="Given as"
        error={field("cases").error ?? field("occasionGives").error}
        hint={
          byCase && listed
            ? `Keeps its ${caseCountText(listed.length)}.`
            : undefined
        }
      >
        {(control) => (
          <RadioGroup
            {...control}
            name="occasionGives"
            required
            value={byCase ? "cases" : "one"}
            onValueChange={(gives) => onByCase(gives === "cases")}
          >
            <RadioGroupItem value="one" hint="The same whatever the Occasion">
              One amount
            </RadioGroupItem>
            <RadioGroupItem
              value="cases"
              hint="Set in the Cases row, each with its own amount"
            >
              A list of Cases
            </RadioGroupItem>
          </RadioGroup>
        )}
      </FormField>
      {!byCase && !noFixedAmount && (
        <div className="flex flex-col gap-1">
          <FormField
            {...field("occasionAllowance")}
            label="Allowance"
            hint={
              {
                days: "Days an Occasion, in half days; 0 for none",
                hours: "Hours and minutes an Occasion; 0 for none",
                weeks: "Whole weeks an Occasion; 0 for none",
                calendarDays: "Whole calendar days an Occasion; 0 for none",
              }[unit]
            }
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
        <Tick
          name="noFixedAmount"
          className="-mt-2"
          checked={noFixedAmount}
          onTick={setNoFixedAmount}
        >
          No fixed amount
        </Tick>
      )}
      {!byCase && (
        <DeadlineFields typed={deadline} onChange={setDeadline} field={field} />
      )}
      {countsEveryDay(unit) ? (
        <p className="text-xs text-muted-foreground">
          {unit === "weeks"
            ? "Never pro-rated: every calendar day counts, so a part-timer’s days off are in it already."
            : "Given whole, whatever a Worker’s Working pattern."}
        </p>
      ) : (
        <Tick
          name="proRate"
          checked={proRate}
          onTick={setProRate}
          hint={occasionProRateExample({
            proRate,
            allowance: byCase || noFixedAmount ? undefined : given,
            unit,
            fullTimeWeek,
            standardDay,
            yearsScaleUp,
          })}
        >
          Pro-rate by Working pattern, up as well as down
        </Tick>
      )}
      {above && <LessThanNote name={above.name} less={less} />}
    </>
  );
}
