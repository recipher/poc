import { FormField } from "@poc/ui/components/form-field";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";

import type { DayCount } from "../../lib/day-counts";
import {
  type CountingPer,
  inheritUnit,
  type LeaveYearUnit,
  leaveYearUnits,
  occasionUnitHints,
  occasionUnits,
  setsOwnUnit,
  unitHints,
  unitNames,
} from "../../lib/policies";
import type { Unit } from "../../lib/unit-facts";
import type { FieldOf } from "./dialog-parts";
import { DayCountField } from "./day-count-field";

const countingChoices = [
  ["none", "Doesn’t count", "No limit, nothing to keep count of"],
  ["leaveYear", "Per Leave year", "An Allowance that starts again each year"],
  [
    "rolling",
    "Per Rolling period",
    "An Allowance in 12 months, say, whatever the Leave year",
  ],
  [
    "occasion",
    "Per Occasion",
    "An Allowance each time something happens, such as a death",
  ],
  ["arrival", "Per Arrival", "An Allowance for each birth or placement"],
] as const satisfies readonly (readonly [CountingPer, string, string])[];

export function CountingFields({
  counts,
  onCounts,
  unit,
  onUnit,
  inherits,
  inherited,
  dayCount,
  onDayCount,
  field,
}: {
  counts: CountingPer;
  onCounts: (counts: CountingPer) => void;
  unit: Unit;
  onUnit: (unit: Unit, inheriting?: boolean) => void;
  inherits: boolean;
  inherited: LeaveYearUnit | undefined;
  dayCount: DayCount;
  onDayCount: (dayCount: DayCount) => void;
  field: FieldOf;
}) {
  const offered = {
    none: leaveYearUnits,
    leaveYear: leaveYearUnits,
    rolling: leaveYearUnits,
    occasion: occasionUnits,
    arrival: occasionUnits,
  }[counts] satisfies readonly Unit[];
  // Never a unit it couldn't set itself.
  const inheritable =
    inherited !== undefined &&
    !setsOwnUnit(counts) &&
    offered.some((unit) => unit === inherited);
  const leftAbove = inherits && inheritable;
  return (
    <>
      <FormField {...field("counts")} group label="Counts">
        {(control) => (
          <RadioGroup
            {...control}
            name="counts"
            required
            value={counts}
            onValueChange={(next) => onCounts(next as CountingPer)}
          >
            {countingChoices.map(([value, label, hint]) => (
              <RadioGroupItem key={value} value={value} hint={hint}>
                {label}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        )}
      </FormField>
      <FormField {...field("unit")} group label="Counted in">
        {(control) => (
          <RadioGroup
            {...control}
            name="unit"
            required
            value={leftAbove ? inheritUnit : unit}
            onValueChange={(next) =>
              next === inheritUnit
                ? inherited && onUnit(inherited, true)
                : onUnit(next as Unit)
            }
          >
            {inheritable && (
              <RadioGroupItem
                value={inheritUnit}
                hint="Left to them, days where they say none"
              >
                As the layers above: {unitNames[inherited]}
              </RadioGroupItem>
            )}
            {offered.map((value) => (
              <RadioGroupItem
                key={value}
                value={value}
                hint={
                  (counts === "occasion" ? occasionUnitHints : unitHints)[value]
                }
              >
                {unitNames[value]}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        )}
      </FormField>
      {leftAbove && (
        <input type="hidden" name="inheritedUnit" value={inherited} />
      )}
      {unit === "calendarDays" && (
        <DayCountField
          dayCount={dayCount}
          onDayCount={onDayCount}
          field={field}
        />
      )}
    </>
  );
}
