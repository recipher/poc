import { atStart, inText } from "../../lib/place-names";
import {
  amountText,
  type CountingPer,
  leaveYearUnitOf,
  occasionAmountText,
  perYearOf,
  rollingAmountText,
  type TypeSettings,
  unitNames,
  unlimited,
} from "../../lib/policies";
import type { Unit } from "../../lib/unit-facts";
import { WarningNote } from "./dialog-parts";
import {
  lowerFirst,
  perArrivalOf,
  perOccasionOf,
  perRollingOf,
} from "./dialog-values";

/** What `settings` give, in the unit they're counted in. */
function givesText(settings: TypeSettings, counts: CountingPer, unit: Unit) {
  const perYear = perYearOf(settings);
  const rolling = perRollingOf(settings);
  const occasion = perOccasionOf(settings);
  const arrival = perArrivalOf(settings);
  if (perYear && counts === "leaveYear") {
    const { cap } = perYear.carryOver.tiers[0];
    const carries =
      cap === null
        ? "carrying nothing over"
        : cap === unlimited
          ? "carrying over all that’s left"
          : `carrying over up to ${amountText(cap, unit)}`;
    return `${amountText(perYear.allowance, unit)} a year, ${carries}`;
  }
  if (rolling && counts === "rolling") {
    return rollingAmountText({ ...rolling, unit: leaveYearUnitOf(unit) });
  }
  if (occasion && counts === "occasion") {
    return lowerFirst(occasionAmountText(occasion));
  }
  return arrival!.allowance === null
    ? "no limit but the Window"
    : `${amountText(arrival!.allowance, unit)} an Arrival`;
}

/**
 * Says that a Type now counted in another unit has to say its amounts again, and
 * what they were: those of the Policy `above`, or else its own before.
 */
export const RestatingNote = ({
  above,
  settings,
  was,
  counts,
  unit,
}: {
  above: string | undefined;
  settings: TypeSettings;
  /** The unit `settings` are counted in. */
  was: Unit;
  counts: CountingPer;
  unit: Unit;
}) => (
  <WarningNote>
    {above ? `${atStart(inText(above))} gives` : "Now it gives"}{" "}
    {givesText(settings, counts, was)}. Counted in{" "}
    {unitNames[unit].toLowerCase()},{" "}
    {above ? "this Policy says its own " : "it says its "}
    {counts === "leaveYear" ? "Allowance and Carry-over cap" : "Allowance"}
    {above ? "" : " afresh"}.
  </WarningNote>
);
