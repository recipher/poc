import type { Result } from "@poc/db";
import { toastError } from "@poc/ui/components/sonner";
import { toastSubmission } from "@poc/ui/react-router";
import { data, redirect } from "react-router";

import { AddWorkingWeek } from "../components/add-working-week";
import { WorkingWeeksGrid } from "../components/working-weeks-grid";
import { holidaysDataContext } from "../data/holidays.server";
import type { WorkingWeeksData } from "../data/working-weeks.server";
import {
  workingWeekRefused,
  workingWeekToasts,
  type WorkingWeekRefusal,
} from "../lib/working-week-toasts";
import {
  countryIn,
  isoWeekdayIn,
  workingWeekIntentIn,
  workingWeeksPath,
  type WorkingWeekIntent,
} from "../lib/working-weeks";

import type { Route } from "./+types/working-weeks-grid";

export async function loader({ context }: Route.LoaderArgs) {
  return {
    workingWeeks: await context.get(holidaysDataContext).listWorkingWeeks(),
  };
}

type Write = (
  holidays: WorkingWeeksData,
  form: FormData,
) => Promise<Result<unknown, WorkingWeekRefusal>> | undefined;

const writes: Record<WorkingWeekIntent, Write> = {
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

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = workingWeekIntentIn(form);
  const written =
    intent && (await writes[intent](context.get(holidaysDataContext), form));
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) return { refused: written.failure };
  return redirect(workingWeeksPath);
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(
    serverAction,
    request,
    workingWeekToasts,
  );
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
