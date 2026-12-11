import { toastError } from "@poc/ui/components/sonner";
import { isCountry } from "@poc/ui/lib/countries";
import { data, redirect } from "react-router";

import { AddWorkingWeek } from "../components/add-working-week";
import { WorkingWeeksGrid } from "../components/working-weeks-grid";
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import { toastSubmission } from "../lib/submission-toast";
import { isoWeekdayNames, isoWeekdays } from "../lib/working-weeks";

import type { Route } from "./+types/settings-working-weeks";

/** The Working weeks listed, by the Country's name. */
export async function loader({ context }: Route.LoaderArgs) {
  return {
    workingWeeks: await context.get(entitiesDataContext).listWorkingWeeks(),
  };
}

/**
 * What a form's `intent` writes, from what it submitted, or `undefined`
 * for a form that's malformed. Each says how it went as a `Result`.
 */
type Write = (
  entities: EntitiesData,
  form: FormData,
) => Promise<{ ok: true } | { ok: false; failure: string }> | undefined;

/** What each of the page's forms' `intent`s writes. */
const writes: Record<string, Write> = {
  add(entities, form) {
    const country = form.get("country");
    if (typeof country !== "string" || !isCountry(country)) return undefined;
    return entities.addWorkingWeek(country);
  },
  remove(entities, form) {
    const country = form.get("country");
    if (typeof country !== "string" || !isCountry(country)) return undefined;
    return entities.removeWorkingWeek(country);
  },
  // Sets the day to what the Administrator saw it become, never flipping
  // it, so a stale page undoes nothing.
  "set-day"(entities, form) {
    const country = form.get("country");
    const day = isoWeekdayIn(form);
    const working = form.get("working");
    if (
      typeof country !== "string" ||
      !isCountry(country) ||
      day === undefined ||
      (working !== "true" && working !== "false")
    ) {
      return undefined;
    }
    return entities.setWorkingDay(country, day, working === "true");
  },
};

/** The form's `day`, if it's an ISO weekday. */
function isoWeekdayIn(form: FormData) {
  const day = Number(form.get("day"));
  return isoWeekdays.find((each) => each === day);
}

/** What each refusal the page didn't foresee says, after "Couldn’t …". */
const refusals: Record<string, string> = {
  alreadyListed: "it’s already listed",
  notListed: "it isn’t listed",
  noWorkingDays: "it’s its last Working day",
};

/**
 * What each `intent` couldn't do, from what it submitted, in a refusal's
 * toast, before the Country's name.
 */
const refusedVerbs: Record<string, (form: FormData) => string> = {
  add: () => "add",
  "set-day": (form) => `change ${isoWeekdayNames[isoWeekdayIn(form)!]} in`,
  remove: () => "remove",
};

/**
 * Writes what the form's `intent` says, then shows the grid again. A
 * refusal the page didn't foresee, such as an Add of a Country someone
 * listed meanwhile, is returned, for the `clientAction` to say why, and
 * the grid loads again, as it is now.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = form.get("intent");
  const write =
    typeof intent === "string" && Object.hasOwn(writes, intent)
      ? writes[intent]
      : undefined;
  const written = await write?.(context.get(entitiesDataContext), form);
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) return { refused: written.failure };
  return redirect("/settings");
}

/**
 * Says what it did once it's done, "Added United Kingdom", or keeps the
 * page as it was, with an error toast, if it fails. A refusal says why,
 * "Couldn’t add United Kingdom: it’s already listed", or "Couldn’t change
 * Wednesday in United Kingdom: it’s its last Working day". Each form submits
 * its Country's `countryName` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, "countryName");
  if (written && typeof written === "object" && "refused" in written) {
    const verb = refusedVerbs[String(form.get("intent"))]?.(form) ?? "save";
    const why = refusals[written.refused] ?? "it changed meanwhile";
    toastError(`Couldn’t ${verb} ${String(form.get("countryName"))}: ${why}`);
  }
  return written;
}

/**
 * Settings' Working weeks tab: the grid of the Countries an Administrator
 * has set, each day a toggle that saves at once and each row ending in
 * Remove, and Add, below it, for a Country not listed. Any Country not
 * listed works Monday to Friday (ADR 0053).
 */
export default function SettingsWorkingWeeks({
  loaderData,
}: Route.ComponentProps) {
  const { workingWeeks } = loaderData;
  const listed = workingWeeks.map(({ country }) => country);

  return (
    <div className="flex flex-col gap-4">
      <WorkingWeeksGrid workingWeeks={workingWeeks} />
      {/* Keyed by what's listed, so it's cleared once its Country is. */}
      <AddWorkingWeek key={listed.join()} listed={listed} />
    </div>
  );
}
