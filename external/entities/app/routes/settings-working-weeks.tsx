import type { Result } from "@poc/db";
import { toastError } from "@poc/ui/components/sonner";
import { countryName } from "@poc/ui/lib/countries";
import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/administrator.server";
import { AddWorkingWeek } from "../components/add-working-week";
import { WorkingWeeksGrid } from "../components/working-weeks-grid";
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import { toastSubmission } from "../lib/submission-toast";
import {
  workingWeekRefused,
  type WorkingWeekRefusal,
} from "../lib/working-week-refusals";
import { countryIn, isoWeekdayIn } from "../lib/working-weeks";

import type { Route } from "./+types/settings-working-weeks";

/** The Working weeks listed, by the Country's name. */
export async function loader({ context }: Route.LoaderArgs) {
  await requireAdministrator(context);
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
) => Promise<Result<unknown, WorkingWeekRefusal>> | undefined;

/** What each of the page's forms' `intent`s writes. */
const writes: Record<string, Write> = {
  add(entities, form) {
    const country = countryIn(form);
    return country && entities.addWorkingWeek(country);
  },
  remove(entities, form) {
    const country = countryIn(form);
    return country && entities.removeWorkingWeek(country);
  },
  // Sets the day to what the Administrator saw it become, never flipping
  // it, so a stale page undoes nothing.
  "set-day"(entities, form) {
    const country = countryIn(form);
    const day = isoWeekdayIn(form);
    const working = form.get("working");
    if (!country || !day || (working !== "true" && working !== "false")) {
      return undefined;
    }
    return entities.setWorkingDay(country, day, working === "true");
  },
};

/**
 * Writes what the form's `intent` says, then shows the grid again. A
 * refusal the page didn't foresee, such as an Add of a Country someone
 * listed meanwhile, is returned, for the `clientAction` to say why, and
 * the grid loads again, as it is now.
 */
export async function action({ request, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const write =
    typeof intent === "string" && Object.hasOwn(writes, intent)
      ? writes[intent]
      : undefined;
  const written = await write?.(context.get(entitiesDataContext), form);
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) return { refused: written.failure };
  return redirect("/settings/working-weeks");
}

/** The Country a form names, by name, for its toast. */
const countryNameIn = (form: FormData) => {
  const country = countryIn(form);
  return country ? countryName(country) : String(form.get("country"));
};

/**
 * Says what it did once it's done, "Added United Kingdom", or keeps the
 * page as it was, with an error toast, if it fails. A refusal says why
 * (`workingWeekRefused`).
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, countryNameIn);
  const country = countryIn(form);
  if (
    country &&
    written &&
    typeof written === "object" &&
    "refused" in written
  ) {
    toastError(workingWeekRefused(country, form, written.refused));
  }
  return written;
}

/**
 * Settings' Working weeks tab: Add, for a Country not listed, above the
 * grid of the Countries an Administrator has set, each day a toggle that
 * saves at once and each row ending in Remove. Any Country not
 * listed works Monday to Friday (ADR 0053).
 */
export default function SettingsWorkingWeeks({
  loaderData,
}: Route.ComponentProps) {
  const { workingWeeks } = loaderData;
  const listed = workingWeeks.map(({ country }) => country);

  return (
    <div className="flex flex-col gap-4">
      {/* Keyed by what's listed, so it's cleared once its Country is. */}
      <AddWorkingWeek key={listed.join()} listed={listed} />
      <WorkingWeeksGrid workingWeeks={workingWeeks} />
    </div>
  );
}
