import { countryName } from "@poc/ui/lib/countries";
import { data, redirect } from "react-router";

import { BackLink } from "../components/back-link";
import { HolidayForm } from "../components/holiday-form";
import {
  fieldErrors,
  holidayInput,
  holidayValues,
} from "../data/holiday-input.server";
import { holidaysDataContext } from "../data/holidays.server";
import { backClasses } from "../lib/columns";
import { countryYearPath, holidayPath } from "../lib/country";
import { notFound } from "../lib/not-found";
import { keepListSearch, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  invalidIn,
  leaveUnsaved,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/holiday-edit";

/** What a Holiday's page keeps of `request`'s URL: the list's search. */
const searchOf = (request: Request) =>
  keepListSearch(new URL(request.url).search);

/**
 * The Holiday with `:id`, to edit, or a 404. Under the wrong Country or
 * year, it redirects to its own Edit, keeping the search. A Removed or
 * Dropped Holiday is read-only, so its Edit shows its page.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const holiday = await context.get(holidaysDataContext).findHoliday(params.id);
  if (!holiday) notFound();

  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  if (holiday.removed || holiday.dropped) {
    throw redirect(holidayPath(holiday) + url.search);
  }
  const canonical = `${holidayPath(holiday)}/edit`;
  if (url.pathname !== canonical) throw redirect(canonical + url.search);
  return {
    holiday,
    regions: await context
      .get(holidaysDataContext)
      .listRegions(holiday.country),
  };
}

/**
 * Saves the Holiday's fields the form submitted, then goes to its page,
 * keeping the Countries' search. A form that doesn't validate comes back
 * with each invalid field's error and what was typed. A Holiday Removed or
 * Dropped since the form opened isn't saved: the `clientAction` says so.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const holidays = context.get(holidaysDataContext);
  const holiday = await holidays.findHoliday(params.id);
  if (!holiday) notFound();

  const values = holidayValues(await request.formData());
  const regions = await holidays.listRegions(holiday.country);
  const parsed = holidayInput(
    holiday.year,
    regions.map(({ code }) => code),
  ).safeParse(values);
  if (!parsed.success) {
    return data({ errors: fieldErrors(parsed.error), values }, { status: 400 });
  }

  const edited = await holidays.editHoliday(params.id, parsed.data);
  if (!edited.ok) {
    if (edited.failure === "notFound") notFound();
    // Read-only since the form opened: the `clientAction` shows it as it
    // is, saying why the edit wasn't saved.
    return {
      refused: edited.failure,
      name: edited.holiday.name,
      to: holidayPath(edited.holiday) + searchOf(request),
    };
  }
  return redirect(holidayPath(edited.holiday) + searchOf(request));
}

/** Why an edit to a read-only Holiday wasn't saved, by what made it so. */
const refusals = {
  removed: "it was removed by someone else",
  dropped: "Sync dropped it",
};

/**
 * Keeps the form as it was, with an error toast, if the save fails
 * unexpectedly. If the Holiday was Removed or Dropped since the form
 * opened, shows its read-only page, with an error toast; what was typed is
 * lost.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const saved = await toastUnexpectedFailure(
    serverAction,
    await failurePrefixFor(request),
  );
  if (saved && "refused" in saved) {
    return leaveUnsaved(
      `Couldn't save ${saved.name}: ${refusals[saved.refused]}`,
      saved.to,
    );
  }
  return saved;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.holiday.name} · Holidays`
        : "Holidays",
    },
  ];
}

/**
 * The Holiday's fields, filled in, to change, in place of its page. Cancel
 * goes back to its page, and ← to the year.
 */
export default function HolidayEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { holiday, regions } = loaderData;
  const search = useListSearch();
  useSubmissionToast();

  return (
    <section
      aria-labelledby="holiday-form-heading"
      className="flex flex-col gap-4"
    >
      <BackLink
        to={{
          pathname: countryYearPath(holiday.country, holiday.year),
          search,
        }}
        label={`${countryName(holiday.country)} ${holiday.year}`}
        className={backClasses(3, 3)}
      />
      <HolidayForm
        title={`Edit ${holiday.name}`}
        year={holiday.year}
        holiday={holiday}
        regions={regions}
        invalid={invalidIn(actionData)}
        cancelTo={{ pathname: holidayPath(holiday), search }}
      />
    </section>
  );
}

export { ErrorBoundary } from "./holiday";
