import {
  type CountingPer,
  type PerLeaveYear,
  takesYearlyParts,
  type Type,
  type Unit,
  unitNames,
} from "../../lib/policies";

/** Lists names in a sentence: "Steps, Protected days and Scheduling rules". */
const listed = new Intl.ListFormat("en-GB");

/**
 * What `type`'s dialog drops of the settings set in their own dialogs, as
 * chosen, before it's saved: its Steps and Scheduling rules where it stops
 * counting per Leave year, its Steps and Protected days where it comes into
 * calendar days, or its Steps alone in another unit, as an amount
 * is never carried across units. In a unit the layer above uses, its amounts
 * start as that layer's, so it says whose Steps it takes in their place.
 */
export function DroppedNote({
  type,
  perYear,
  counts,
  unit,
  keepsSteps,
  takesFrom,
}: {
  type: Type;
  /** How it counts per Leave year now. */
  perYear: PerLeaveYear;
  counts: CountingPer;
  unit: Unit;
  keepsSteps: boolean;
  /** The Policy above whose Steps it takes in `unit`, if it does. */
  takesFrom: string | undefined;
}) {
  const { steps, carryOver, schedulingRules = [] } = perYear;
  const className = "text-xs font-medium text-amber-700";
  const takesParts = takesYearlyParts(unit);
  if (counts === "leaveYear" && takesParts) {
    if (takesFrom) {
      return (
        <p className={className}>
          Counted in {unitNames[unit].toLowerCase()} now, {type.name}{" "}
          {steps
            ? `drops its Steps here and takes ${takesFrom}’s`
            : `takes ${takesFrom}’s Steps here`}
          : change them in their own row.
        </p>
      );
    }
    return steps && !keepsSteps ? (
      <p className={className}>
        Counted in {unitNames[unit].toLowerCase()} now, {type.name} drops its
        Steps here: set them again in their own row.
      </p>
    ) : null;
  }
  const dropped = [
    ...(steps ? ["Steps"] : []),
    ...(counts === "leaveYear" && carryOver.protectedBy.length > 0
      ? ["Protected days"]
      : []),
    ...(counts !== "leaveYear" && schedulingRules.length > 0
      ? ["Scheduling rules"]
      : []),
  ];
  return dropped.length > 0 ? (
    <p className={className}>
      {counts === "leaveYear"
        ? `Counted in ${unitNames[unit].toLowerCase()} now`
        : "Not counted per Leave year"}
      , {type.name} drops its {listed.format(dropped)} here.
    </p>
  ) : null;
}
