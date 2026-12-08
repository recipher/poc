import { countryName } from "@poc/ui/lib/countries";
import { data, redirect, useParams } from "react-router";

import { BackLink } from "../components/back-link";
import { HolidayForm } from "../components/holiday-form";
import {
  fieldErrors,
  holidayInput,
  holidayValues,
} from "../data/holiday-input.server";
import { holidaysDataContext } from "../data/holidays.server";
import { backClasses } from "../lib/columns";
import {
  countryOfParam,
  countryYearPath,
  holidayPath,
  yearOfParam,
} from "../lib/country";
import { keepListSearch, listSearchOf, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  invalidIn,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/holiday-new";

/** The Regions the Country's Holiday may be in, for the form to offer. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const country = countryOfParam(params.country);
  return {
    regions: await context.get(holidaysDataContext).listRegions(country),
  };
}

/**
 * Adds the Holiday the form submitted to the URL's Country and year, then
 * goes to its page, keeping the Countries' search. A form that doesn't
 * validate comes back with each invalid field's error and what was typed.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const country = countryOfParam(params.country);
  const year = yearOfParam(params.year);
  const holidays = context.get(holidaysDataContext);

  const values = holidayValues(await request.formData());
  const regions = await holidays.listRegions(country);
  const parsed = holidayInput(
    year,
    regions.map(({ code }) => code),
  ).safeParse(values);
  if (!parsed.success) {
    return data({ errors: fieldErrors(parsed.error), values }, { status: 400 });
  }

  const holiday = await holidays.addHoliday(country, year, parsed.data);
  return redirect(
    holidayPath(holiday) + keepListSearch(new URL(request.url).search),
  );
}

/** Keeps the form as it was, with an error toast, if the save fails. */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta() {
  return [{ title: "New holiday · Holidays" }];
}

/**
 * A blank Holiday to add to the Country's year, in place of the Holiday
 * column, in the Region viewed, if any. Cancel and ← go back to the year.
 */
export default function HolidayNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const params = useParams();
  const country = countryOfParam(params.country);
  const year = yearOfParam(params.year);
  const search = useListSearch();
  const { region } = listSearchOf(search);
  const back = { pathname: countryYearPath(country, year), search };
  useSubmissionToast();

  return (
    <section
      aria-labelledby="holiday-form-heading"
      className="flex flex-col gap-4"
    >
      <BackLink
        to={back}
        label={`${countryName(country)} ${year}`}
        className={backClasses(3, 3)}
      />
      <HolidayForm
        title="New holiday"
        year={year}
        intent="add"
        regions={loaderData.regions}
        holiday={
          region
            ? {
                name: "",
                date: "",
                observed: null,
                regions: [region.toUpperCase()],
              }
            : undefined
        }
        invalid={invalidIn(actionData)}
        cancelTo={back}
      />
    </section>
  );
}
