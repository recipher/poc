import type { Result } from "@poc/db";
import { toastError } from "@poc/ui/components/sonner";
import { data, redirect } from "react-router";

import { AddWorkingWeek } from "../components/add-working-week";
import { WorkingWeeksGrid } from "../components/working-weeks-grid";
import { holidaysDataContext } from "../data/holidays.server";
import type { WorkingWeeksData } from "../data/working-weeks.server";
import { toastSubmission } from "../lib/submission-toast";
import {
  workingWeekRefused,
  workingWeekSaid,
  type WorkingWeekRefusal,
} from "../lib/working-week-toasts";
import {
  countryIn,
  isoWeekdayIn,
  workingWeeksPath,
} from "../lib/working-weeks";

import type { Route } from "./+types/working-weeks-grid";

/** The Working weeks listed, by the Country's name. */
export async function loader({ context }: Route.LoaderArgs) {
  return {
    workingWeeks: await context.get(holidaysDataContext).listWorkingWeeks(),
  };
}

/**
 * What a form's `intent` writes, from what it submitted, or `undefined`
 * for a form that's malformed. Each says how it went as a `Result`.
 */
type Write = (
  holidays: WorkingWeeksData,
  form: FormData,
) => Promise<Result<unknown, WorkingWeekRefusal>> | undefined;

/** What each of the page's forms' `intent`s writes. */
const writes: Record<string, Write> = {
  add(holidays, form) {
    const country = countryIn(form);
    return country && holidays.addWorkingWeek(country);
  },
  remove(holidays, form) {
    const country = countryIn(form);
    return country && holidays.removeWorkingWeek(country);
  },
  // Sets the day to what the Administrator saw it become, never flipping
  // it, so a stale page undoes nothing.
  "set-day"(holidays, form) {
    const country = countryIn(form);
    const day = isoWeekdayIn(form);
    const working = form.get("working");
    if (!country || !day || (working !== "true" && working !== "false")) {
      return undefined;
    }
    return holidays.setWorkingDay(country, day, working === "true");
  },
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
  const written = await write?.(context.get(holidaysDataContext), form);
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) return { refused: written.failure };
  return redirect(workingWeeksPath);
}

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
  const written = await toastSubmission(serverAction, request, workingWeekSaid);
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
 * The Working weeks tab: Add, for a Country not listed, above the
 * grid of the Countries an Administrator has set, each day a toggle that
 * saves at once and each row ending in Remove. Any Country not
 * listed works Monday to Friday (ADR 0122).
 */
export default function WorkingWeeksTab({ loaderData }: Route.ComponentProps) {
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
