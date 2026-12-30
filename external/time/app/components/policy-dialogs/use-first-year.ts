import { useState } from "react";

import type { FirstYearByMonth } from "../../lib/policies";
import type { FirstYearSlice } from "../../lib/type-settings/whole-first-year";
import type { Unit } from "../../lib/unit-facts";
import { givenOf, typedOf } from "./dialog-values";

export const firstYearChoices = {
  share: "A share of it",
  whole: "The whole of it",
  byMonth: "An amount for each full month",
} as const;

export type FirstYearChoice = keyof typeof firstYearChoices;

const choiceOf = (says: FirstYearSlice | undefined): FirstYearChoice =>
  says?.wholeFirstYear ? "whole" : says?.firstYearByMonth ? "byMonth" : "share";

/**
 * What the dialog holds of joiners' first Leave year: as it was sent, or as the
 * Policy has it, or the layer above where it leaves it. Its amounts are blank in
 * a unit nothing gave them in.
 */
export function useFirstYear(
  values: Record<string, string> | undefined,
  own: FirstYearSlice | undefined,
  above: FirstYearSlice | undefined,
  unit: Unit,
  units: Partial<Record<"own" | "above", Unit | null>>,
) {
  const amountsIn = (unit: Unit): FirstYearByMonth | undefined =>
    (units.own === unit ? own?.firstYearByMonth : undefined) ??
    (units.above === unit ? above?.firstYearByMonth : undefined);
  const [choice, onChoice] = useState<FirstYearChoice>(() =>
    values
      ? values.wholeFirstYear !== undefined
        ? "whole"
        : values.firstYearByMonth !== undefined
          ? "byMonth"
          : "share"
      : own?.wholeFirstYear != null
        ? choiceOf(own)
        : // An amount in another unit isn't passed on: joiners get a share.
          choiceOf(above) === "byMonth" && !amountsIn(unit)
          ? "share"
          : choiceOf(above),
  );
  const typedIn = (unit: Unit) => {
    const amounts = amountsIn(unit);
    return {
      amount: typedOf(amounts?.amount, unit),
      most: typedOf(amounts?.most, unit),
    };
  };
  const typedAs = (field: string) => ({
    value: values?.[field] ?? "",
    minutes: values?.[`${field}Minutes`] ?? "",
  });
  const [typed, onTyped] = useState(() =>
    values?.firstYearByMonth !== undefined
      ? {
          amount: typedAs("firstYearMonthAmount"),
          most: typedAs("firstYearMost"),
        }
      : typedIn(unit),
  );
  const amount = givenOf(typed.amount, unit);
  const most = givenOf(typed.most, unit);
  return {
    choice,
    onChoice,
    typed,
    onTyped,
    onUnit: (next: Unit) => onTyped(typedIn(next)),
    says: {
      wholeFirstYear: choice === "whole",
      ...(choice === "byMonth" && {
        firstYearByMonth: {
          amount: amount ?? Number.NaN,
          most: most ?? Number.NaN,
        },
      }),
    } satisfies FirstYearSlice,
    // A share goes unsaid unless there's something it turns off.
    sent:
      choice !== "share" ||
      choiceOf(above) !== "share" ||
      own?.wholeFirstYear != null,
  };
}
