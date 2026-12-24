import {
  type Counting,
  type CountingPer,
  type Type,
  type Unit,
  unitNames,
} from "../../lib/policies";

/**
 * What `type`'s dialog drops of the settings set in their own dialogs, as
 * chosen, before it's saved: its Steps and Scheduling rules where it stops
 * counting per Leave year, or its Steps alone in another unit, as an amount
 * is never carried across units.
 */
export function DroppedNote({
  type,
  perYear,
  counts,
  unit,
  keepsSteps,
}: {
  type: Type;
  /** How it counts per Leave year now. */
  perYear: Extract<Counting, { per: "leaveYear" }>;
  counts: CountingPer;
  unit: Unit;
  keepsSteps: boolean;
}) {
  const { steps, schedulingRules = [] } = perYear;
  const className = "text-xs font-medium text-amber-700";
  if (counts === "leaveYear") {
    return steps && !keepsSteps ? (
      <p className={className}>
        Counted in {unitNames[unit].toLowerCase()} now, {type.name} drops its
        Steps here: set them again in their own row.
      </p>
    ) : null;
  }
  const dropped = [
    ...(steps ? ["Steps"] : []),
    ...(schedulingRules.length > 0 ? ["Scheduling rules"] : []),
  ];
  return dropped.length > 0 ? (
    <p className={className}>
      Not counted per Leave year, {type.name} drops its {dropped.join(" and ")}{" "}
      here.
    </p>
  ) : null;
}
