import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { data, isRouteErrorResponse } from "react-router";

import { WorkingWeeksGrid } from "../components/working-weeks-grid";
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import {
  isoWeekdayNames,
  isoWeekdays,
  type IsoWeekday,
} from "../lib/working-weeks";

import type { Route } from "./+types/settings-working-weeks";

/** The Working weeks listed, by the Country's name. */
export async function loader({ context }: Route.LoaderArgs) {
  return {
    workingWeeks: await context.get(entitiesDataContext).listWorkingWeeks(),
  };
}

/**
 * What a Working weeks write did, for its toast: done, or refused, as
 * `message` says.
 */
export interface Outcome {
  ok: boolean;
  message: string;
}

/**
 * Each of the action's intents: what it writes from the form it's sent,
 * and what its toast says. A form it can't read is a 400.
 */
const intents: Record<
  string,
  (form: FormData, entities: EntitiesData) => Promise<Outcome>
> = {
  // Sets a day to what the Administrator saw it become, never flipping it.
  async "set-day"(form, entities) {
    const country = String(form.get("country"));
    const day = Number(form.get("day"));
    const working = form.get("working");
    if (
      !isCountry(country) ||
      !isoWeekdays.includes(day as IsoWeekday) ||
      (working !== "true" && working !== "false")
    ) {
      throw data(null, { status: 400 });
    }
    const name = countryName(country);
    const dayName = isoWeekdayNames[day as IsoWeekday];
    const set = await entities.setWorkingDay(
      country,
      day as IsoWeekday,
      working === "true",
    );
    if (set.ok) {
      return {
        ok: true,
        message:
          working === "true"
            ? `${dayName} is now a Working day in ${name}`
            : `${dayName} is no longer a Working day in ${name}`,
      };
    }
    return {
      ok: false,
      message:
        set.failure === "noWorkingDays"
          ? `Couldn’t change ${dayName} in ${name}: it’s ${name}’s last Working day`
          : `Couldn’t change ${dayName} in ${name}: it isn’t listed`,
    };
  },
};

/**
 * Writes the Working weeks as the form's `intent` says, and says how it
 * went, for the toast. Refusals are answers, not errors: the page reloads
 * either way, showing what's saved.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = form.get("intent");
  const write =
    typeof intent === "string" && Object.hasOwn(intents, intent)
      ? intents[intent]
      : undefined;
  if (!write) throw data(null, { status: 400 });
  return write(form, context.get(entitiesDataContext));
}

/**
 * Shows the server action's outcome as a toast: a success, or an error
 * saying why it was refused. A failure it didn't expect (a network failure
 * or a 5xx) shows an error toast too, leaving the page as it was.
 */
export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  try {
    const outcome = await serverAction();
    if (outcome.ok) toastSuccess(outcome.message);
    else toastError(outcome.message);
    return outcome;
  } catch (error) {
    if (error instanceof Response) throw error;
    if (isRouteErrorResponse(error) && error.status < 500) throw error;
    toastError(
      "Couldn’t save the Working weeks: something went wrong. Try again.",
    );
    return data<Outcome>({ ok: false, message: "" }, { status: 500 });
  }
}

/**
 * Settings' Working weeks tab: the grid of the Countries an Administrator
 * has set, each day a toggle that saves at once. Any Country not listed
 * works Monday to Friday (ADR 0053).
 */
export default function SettingsWorkingWeeks({
  loaderData,
}: Route.ComponentProps) {
  return <WorkingWeeksGrid workingWeeks={loaderData.workingWeeks} />;
}
