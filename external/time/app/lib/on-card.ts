import { overlaps } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/** What says whose card a Requirement is shown on: its Type, and the first day of its card's Leave year. */
interface ShownRequirement {
  typeId: string;
  onCardFrom: string;
}

/** What says whose cards a broken Limit is shown on: its Type, and its Block's days. */
interface ShownLimit {
  typeId: string;
  firstDay: string;
  lastDay: string;
}

/**
 * Those of `requirements` and `brokenLimits` that belong on a Balance's
 * card, for the page and the Assistant's Tools alike: its Type's
 * Requirements shown in its Leave year, and its Type's Limits broken by a
 * Block with a day in it.
 */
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
