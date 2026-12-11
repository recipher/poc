import { countryName, type Country } from "@poc/ui/lib/countries";

import { isoWeekdayIn, isoWeekdayNames } from "./working-weeks";

/**
 * Why a write to a Working week is refused: its Country is listed already
 * (`alreadyListed`, on Add), or isn't listed (`notListed`), or it would
 * leave its Country no Working day (`noWorkingDays`).
 */
export type WorkingWeekRefusal =
  "alreadyListed" | "notListed" | "noWorkingDays";

/** Why each refusal is, after "Couldn’t …: ". */
const reasons = {
  alreadyListed: "it’s already listed",
  notListed: "it isn’t listed",
  noWorkingDays: "it’s its last Working day",
} as const satisfies Record<WorkingWeekRefusal, string>;

/** What each of the Working weeks tab's `intent`s couldn't do, from its form. */
const refusedVerbs: Record<string, (form: FormData) => string> = {
  add: () => "add",
  "set-day": (form) => `change ${isoWeekdayNames[isoWeekdayIn(form)!]} in`,
  remove: () => "remove",
};

/**
 * A refused write to `country`'s Working week as its error toast says it,
 * from the form that asked for it: "Couldn’t add United Kingdom: it’s
 * already listed", "Couldn’t change Wednesday in United Kingdom: it’s its
 * last Working day".
 */
export function workingWeekRefused(
  country: Country,
  form: FormData,
  refusal: WorkingWeekRefusal,
) {
  const verb = refusedVerbs[String(form.get("intent"))]?.(form) ?? "save";
  return `Couldn’t ${verb} ${countryName(country)}: ${reasons[refusal]}`;
}
