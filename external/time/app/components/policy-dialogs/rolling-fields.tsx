import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

import type { DayCount } from "../../lib/day-counts";
import { tickClass } from "../../lib/dialog-form";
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
import { AmountInput, LessThanNote, Suggestion } from "./dialog-parts";
import { givenOf, typedOf, type Typed } from "./dialog-values";

/**
 * The settings of a Type counted per Rolling period (ADR 0103), its unit
 * chosen above them, as a sentence: its Allowance, in so many months or
 * weeks, from the first day taken or back from each day taken, with an example in dates; and whether
 * it's pro-rated, up as well as down, with another, but in calendar days,
 * which never are (ADR 0119). Where the layer above
 * counts it so too, in the same unit, and this gives less, a note says
 * how, never a refusal.
 */
export function RollingFields({
  unit,
  dayCount,
  initial,
  blank = false,
  runs,
  onRuns,
  values,
  errors,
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
  /** Whether its Allowance starts blank, to be said in `unit`. */
  blank?: boolean;
  /** Which way it runs. */
  runs: RollingRuns;
  onRuns: (runs: RollingRuns) => void;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  /** The layer above's per-Rolling-period setting, in `unit`, and its name. */
  above: { name: string; setting: RollingSetting } | undefined;
  /** The Allowance converted from the layer above's, where it's in another unit. */
  suggestion?: { amount: number; note: string };
  /** What the pro-rating example is worked against, as in the Type dialog. */
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
  yearsScaleUp: boolean;
}) {
  const id = useId();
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
    above && given !== undefined && length
      ? rollingLessThan(
          { unit, dayCount, allowance: given, length, runs, proRate },
          { ...above.setting, unit },
        )
      : [];
  const wrong = [
    errors.rollingAllowance,
    errors.rollingLength,
    errors.rollingLengthUnit,
    errors.rollingRuns,
  ].filter((message) => message !== undefined);

  return (
    <>
      <fieldset
        aria-labelledby={`${id}-period`}
        aria-describedby={wrong.length > 0 ? `${id}-wrong` : undefined}
        className="flex flex-col gap-1.5"
      >
        <legend id={`${id}-period`} className="mb-1.5 text-sm font-medium">
          Allowance
        </legend>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <AmountInput
            control={
              errors.rollingAllowance ? { "aria-invalid": true } : undefined
            }
            name="rollingAllowance"
            label="Allowance"
            unit={unit}
            typed={allowance}
            onChange={setAllowance}
          />
          <span>
            {{ days: "days ", hours: "", calendarDays: "calendar days " }[unit]}
            {runs === "forward" ? "in" : "in any"}
          </span>
          <Input
            name="rollingLength"
            type="number"
            aria-label="Rolling period’s length"
            aria-invalid={errors.rollingLength ? true : undefined}
            min={1}
            max={mostRollingLength[lengthUnit]}
            className="w-18"
            value={count}
            onChange={(event) => setCount(event.target.value)}
          />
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
        {wrong.length > 0 && (
          <div
            id={`${id}-wrong`}
            data-refusal
            className="text-xs font-medium text-destructive"
          >
            {wrong.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        )}
        {suggestion && (
          <Suggestion
            unit={unit}
            suggestion={suggestion}
            onUse={(amount) => setAllowance(typedOf(amount, unit))}
          />
        )}
        <p className="text-xs text-muted-foreground">
          {length && `${rollingExampleText({ length, runs })} `}
          Days beyond the Allowance are shown, never refused.
        </p>
      </fieldset>
      {countsEveryDay(unit) ? (
        <p className="text-xs text-muted-foreground">
          Given whole, whatever a Worker’s Working pattern.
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
            {rollingProRateExample({
              runs,
              proRate,
              allowance: given,
              unit,
              fullTimeWeek,
              standardDay,
              yearsScaleUp,
            })}
          </p>
        </div>
      )}
      {above && <LessThanNote name={above.name} less={less} />}
    </>
  );
}
