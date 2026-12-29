import { overlaps } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

interface ShownRequirement {
  typeId: string;
  onCardFrom: string;
}

interface ShownLimit {
  typeId: string;
  firstDay: string;
  lastDay: string;
}

export function onCardOf<
  Shown extends ShownRequirement,
  Broken extends ShownLimit,
>(
  { type, bounds }: { type: { id: string }; bounds: LeaveYearBounds },
  {
    requirements,
    brokenLimits,
  }: { requirements: readonly Shown[]; brokenLimits: readonly Broken[] },
) {
  const inYear = { firstDay: bounds.start, lastDay: bounds.end };
  return {
    requirements: requirements.filter(
      ({ typeId, onCardFrom }) =>
        typeId === type.id && onCardFrom === bounds.start,
    ),
    brokenLimits: brokenLimits.filter(
      (limit) => limit.typeId === type.id && overlaps(limit, inYear),
    ),
  };
}
