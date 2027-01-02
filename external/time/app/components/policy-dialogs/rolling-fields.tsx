import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useState } from "react";

import type { DayCount } from "../../lib/day-counts";
import type { FullTimeWeek, LeaveYearUnit } from "../../lib/policies";
import {
  mostRollingLength,
  type RollingLengthUnit,
  rollingLengthUnits,
  type RollingRuns,
  rollingRuns,
  rollingRunsTexts,
  type RollingSetting,
} from "../../lib/rolling-setting";
import {
  rollingExampleText,
  rollingLessThan,
  rollingProRateExample,
} from "../../lib/rolling-periods";
import { countsEveryDay } from "../../lib/unit-facts";
import {
  AmountInput,
  type FieldOf,
  LessThanNote,
  Suggestion,
} from "./dialog-parts";
import { givenOf, typedOf, type Typed } from "./dialog-values";
import { Tick } from "../tick";

export function RollingFields({
  unit,
  dayCount,
  initial,
  blank = false,
  runs,
  onRuns,
  values,
  field,
  above,
  suggestion,
  fullTimeWeek,
  standardDay,
  yearsScaleUp,
}: {
  unit: LeaveYearUnit;
  /** Which days it counts, in calendar days. */
  dayCount: DayCount;
  initial: RollingSetting;
  blank?: boolean;
  runs: RollingRuns;
  onRuns: (runs: RollingRuns) => void;
  values: Record<string, string> | undefined;
  field: FieldOf;
  above: { name: string; setting: RollingSetting } | undefined;
  suggestion?: { amount: number; note: string };
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
  yearsScaleUp: boolean;
}) {
  const [allowance, setAllowance] = useState<Typed>(
    values
      ? {
          value: values.rollingAllowance ?? "",
          minutes: values.rollingAllowanceMinutes ?? "",
        }
      : typedOf(blank ? null : initial.allowance, unit),
  );
  const [count, setCount] = useState(
    values?.rollingLength ?? String(initial.length.count),
  );
  const [lengthUnit, setLengthUnit] = useState<RollingLengthUnit>(
    (values?.rollingLengthUnit as RollingLengthUnit | undefined) ??
      initial.length.unit,
  );
  const [proRate, setProRate] = useState(
    values ? values.proRate !== undefined : initial.proRate,
  );
  const given = givenOf(allowance, unit);
  const length =
    Number.isInteger(Number(count)) &&
    Number(count) >= 1 &&
    Number(count) <= mostRollingLength[lengthUnit]
      ? { count: Number(count), unit: lengthUnit }
      : undefined;
  const less =
    above && length
      ? rollingLessThan(
          { unit, dayCount, allowance: given, length, runs, proRate },
          above.setting,
        )
      : [];
  const amount = field("rollingAllowance");
  const period = field("rollingLength");
  // One sentence, so one line beneath it says what's wrong with any of it.
  const wrong = [
    amount.error,
    period.error,
    field("rollingLengthUnit").error,
    field("rollingRuns").error,
  ].filter((message) => message !== undefined);

  return (
    <>
      <FormField
        {...amount}
        group
        label="Allowance"
        hint={`${length ? `${rollingExampleText({ length, runs })} ` : ""}Days beyond the Allowance are shown, never refused.`}
        {...(wrong.length > 0 && { error: wrong.join(". ") })}
      >
        {({ "aria-labelledby": label, ...control }) => (
          <div
            role="group"
            aria-labelledby={label}
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            <AmountInput
              inGroup
              control={{
                id: control.id,
                "aria-describedby": control["aria-describedby"],
                ...(amount.error && { "aria-invalid": true }),
              }}
              name="rollingAllowance"
              label="Allowance"
              unit={unit}
              typed={allowance}
              onChange={setAllowance}
            />
            <span>
              {
                { days: "days ", hours: "", calendarDays: "calendar days " }[
                  unit
                ]
              }
              {runs === "forward" ? "in" : "in any"}
            </span>
            <span data-field={period.name}>
              <Input
                id={period.id}
                name="rollingLength"
                type="number"
                aria-label="Rolling period’s length"
                aria-describedby={control["aria-describedby"]}
                {...(period.error && { "aria-invalid": true })}
                min={1}
                max={mostRollingLength[lengthUnit]}
                className="w-18"
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </span>
            <input type="hidden" name="rollingLengthUnit" value={lengthUnit} />
            <Select
              value={lengthUnit}
              onValueChange={(next) => setLengthUnit(next as RollingLengthUnit)}
            >
              <SelectTrigger aria-label="Rolling period in" className="w-26">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {rollingLengthUnits.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input type="hidden" name="rollingRuns" value={runs} />
            <Select
              value={runs}
              onValueChange={(next) => onRuns(next as RollingRuns)}
            >
              <SelectTrigger aria-label="Rolling period runs" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {rollingRuns.map((value) => (
                  <SelectItem key={value} value={value}>
                    {rollingRunsTexts[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </FormField>
      {suggestion && (
        <Suggestion
          unit={unit}
          suggestion={suggestion}
          onUse={(amount) => setAllowance(typedOf(amount, unit))}
        />
      )}
      {countsEveryDay(unit) ? (
        <p className="text-xs text-muted-foreground">
          Given whole, whatever a Worker’s Working pattern.
        </p>
      ) : (
        <Tick
          name="proRate"
          checked={proRate}
          onTick={setProRate}
          hint={rollingProRateExample({
            runs,
            proRate,
            allowance: given,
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
