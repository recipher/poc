import { useId } from "react";

import type { DayCount } from "../../lib/day-counts";
import { tickClass } from "../../lib/dialog-form";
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
  errors,
}: {
  counts: CountingPer;
  onCounts: (counts: CountingPer) => void;
  unit: Unit;
  onUnit: (unit: Unit, inheriting?: boolean) => void;
  inherits: boolean;
  inherited: LeaveYearUnit | undefined;
  dayCount: DayCount;
  onDayCount: (dayCount: DayCount) => void;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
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
  return (
    <>
      <fieldset
        aria-labelledby={`${id}-counts`}
        className="flex flex-col gap-1.5"
      >
        <legend id={`${id}-counts`} className="mb-1.5 text-sm font-medium">
          Counts
        </legend>
        {/* One grid, so every hint starts where the longest name ends. */}
        <div className="grid grid-cols-[auto_auto_1fr] gap-x-2 gap-y-1.5">
          {countingChoices.map(([value, label, hint]) => (
            <label
              key={value}
              className="col-span-full grid grid-cols-subgrid items-center"
            >
              <input
                type="radio"
                name="counts"
                value={value}
                className={tickClass}
                checked={counts === value}
                onChange={() => onCounts(value)}
              />
              <span className="mr-3 whitespace-nowrap">{label}</span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </label>
          ))}
        </div>
        {errors.counts && (
          <p className="text-xs font-medium text-destructive">
            {errors.counts}
          </p>
        )}
      </fieldset>
      <fieldset
        aria-labelledby={`${id}-unit`}
        className="flex flex-col gap-1.5"
      >
        <legend id={`${id}-unit`} className="mb-1.5 text-sm font-medium">
          Counted in
        </legend>
        {inheritable && (
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="unit"
              value={inheritUnit}
              className={tickClass}
              checked={inherits}
              onChange={() => onUnit(inherited, true)}
            />
            {/* One flex item, so the name and its hint wrap as text. */}
            <span>
              As the layers above: {unitNames[inherited]}{" "}
              <span className="text-xs text-muted-foreground">
                Left to them, days where they say none
              </span>
            </span>
          </label>
        )}
        {inherits && inheritable && (
          <input type="hidden" name="inheritedUnit" value={inherited} />
        )}
        {offered.map((value) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name="unit"
              value={value}
              className={tickClass}
              checked={unit === value && !(inherits && inheritable)}
              onChange={() => onUnit(value)}
            />
            <span>
              {unitNames[value]}{" "}
              <span className="text-xs text-muted-foreground">
                {(counts === "occasion" ? occasionUnitHints : unitHints)[value]}
              </span>
            </span>
          </label>
        ))}
        {errors.unit && (
          <p className="text-xs font-medium text-destructive">{errors.unit}</p>
        )}
      </fieldset>
      {unit === "calendarDays" && (
        <DayCountField
          dayCount={dayCount}
          onDayCount={onDayCount}
          errors={errors}
        />
      )}
    </>
  );
}
