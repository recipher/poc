import {
  type CountingPer,
  type PerLeaveYear,
  type Type,
  unitNames,
} from "../../lib/policies";
import { possessive } from "../../lib/place-names";
import type { Unit } from "../../lib/unit-facts";

const listed = new Intl.ListFormat("en-GB");

export function DroppedNote({
  type,
  perYear,
  counts,
  unit,
  keepsSteps,
  takesFrom,
}: {
  type: Type;
  perYear: PerLeaveYear;
  counts: CountingPer;
  unit: Unit;
  keepsSteps: boolean;
  takesFrom: string | undefined;
}) {
  const { steps, schedulingRules = [] } = perYear;
  const className = "text-xs font-medium text-warning-text";
  if (counts === "leaveYear") {
    if (takesFrom) {
      return (
        <p className={className}>
          Counted in {unitNames[unit].toLowerCase()} now, {type.name}{" "}
          {steps
            ? `drops its Steps here and takes ${possessive(takesFrom)}`
            : `takes ${possessive(takesFrom)} Steps here`}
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
    ...(schedulingRules.length > 0 ? ["Scheduling rules"] : []),
  ];
  return dropped.length > 0 ? (
    <p className={className}>
      Not counted per Leave year, {type.name} drops its {listed.format(dropped)}{" "}
      here.
    </p>
  ) : null;
}
