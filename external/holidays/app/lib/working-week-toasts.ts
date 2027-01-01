import { countryName, type Country } from "@poc/ui/lib/countries";
import { isoWeekdayNames } from "@poc/ui/lib/working-weeks";
import type { SubmissionMessages } from "@poc/ui/react-router";

import {
  countryIn,
  isoWeekdayIn,
  workingWeekIntentIn,
  type WorkingWeekIntent,
} from "./working-weeks";

export type WorkingWeekRefusal =
  "alreadyListed" | "notListed" | "noWorkingDays";

const reasons = {
  alreadyListed: "it’s already listed",
  notListed: "it isn’t listed",
  noWorkingDays: "it’s its last Working day",
} as const satisfies Record<WorkingWeekRefusal, string>;

const dayIn = (form: FormData) => isoWeekdayNames[isoWeekdayIn(form)!];

interface Wording {
  done: (name: string, form: FormData) => string;
  failed: string;
  refused: (form: FormData) => string;
}

const wordings: Record<WorkingWeekIntent, Wording> = {
  add: {
    done: (name) => `Added ${name}`,
    failed: "save",
    refused: () => "add",
  },
  remove: {
    done: (name) => `Removed ${name}`,
    failed: "remove",
    refused: () => "remove",
  },
  "set-day": {
    done: (name, form) =>
      form.get("working") === "true"
        ? `${dayIn(form)} is now a Working day in ${name}`
        : `${dayIn(form)} is no longer a Working day in ${name}`,
    failed: "save",
    refused: (form) => `change ${dayIn(form)} in`,
  },
};

const wordingOf = (form: FormData) => wordings[workingWeekIntentIn(form)!];

/**
 * What's said of a Working week's `form`, for `toastSubmission`: "Saturday is
 * now a Working day in United Kingdom" once it's saved. Remove asks in a
 * dialog, which shows its own failure.
 */
export function workingWeekToasts(form: FormData): SubmissionMessages {
  // The server refuses a form with no Country, as a 400.
  const country = countryIn(form);
  const name = country ? countryName(country) : String(form.get("country"));
  const { done, failed } = wordingOf(form);
  return {
    saved: done(name, form),
    failed: `Couldn’t ${failed} ${name}: something went wrong. Try again.`,
    failedIn: workingWeekIntentIn(form) === "remove" ? "dialog" : "toast",
  };
}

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
  const verb = wordingOf(form).refused(form);
  return `Couldn’t ${verb} ${countryName(country)}: ${reasons[refusal]}`;
}
