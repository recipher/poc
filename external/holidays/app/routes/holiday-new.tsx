import { countryName } from "@poc/ui/lib/countries";
import { data, redirect, useParams } from "react-router";

import { BackLink } from "../components/back-link";
import { HolidayForm } from "../components/holiday-form";
import { fieldErrors, holidayInput } from "../data/holiday-input.server";
import { holidaysDataContext } from "../data/holidays.server";
import { backClasses } from "../lib/columns";
import {
  countryOfParam,
  countryYearPath,
  holidayPath,
  yearOfParam,
} from "../lib/country";
import { keepListSearch, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  invalidIn,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/holiday-new";

/**
 * Adds the Holiday the form submitted, nationwide, to the URL's Country and
 * year, then goes to its page, keeping the Countries' search. A form that
 * doesn't validate comes back with each invalid field's error and what was
 * typed.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const country = countryOfParam(params.country);
  const year = yearOfParam(params.year);

  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const parsed = holidayInput(year).safeParse(values);
  if (!parsed.success) {
    return data({ errors: fieldErrors(parsed.error), values }, { status: 400 });
  }

  const holiday = await context
    .get(holidaysDataContext)
    .addHoliday(country, year, parsed.data);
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
 * column. Cancel and ← go back to the year.
 */
export default function HolidayNew({ actionData }: Route.ComponentProps) {
  const params = useParams();
  const country = countryOfParam(params.country);
  const year = yearOfParam(params.year);
  const search = useListSearch();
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
        invalid={invalidIn(actionData)}
        cancelTo={back}
      />
    </section>
  );
}
