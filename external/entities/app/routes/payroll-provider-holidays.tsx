import { data, redirect } from "react-router";

import { PartyHolidaysTab } from "../components/party-holidays";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import {
  toastPartyDay,
  writePartyDay,
  yearOf,
  yearsToOffer,
} from "../lib/party-holidays-form";
import {
  keepPayrollProviderSearch,
  payrollProvidersPath,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";

import type { Route } from "./+types/payroll-provider-holidays";

/** The Payroll provider with `id`, as the Party whose days these are. */
const partyOf = (id: string): PartyRef => ({ party: "payrollProvider", id });

/**
 * The Payroll provider's Holidays, Closures and Worked Holidays in
 * `:year`, the current year by default, the years to offer, and whether
 * they can be changed: not while it's Archived. Like the rest of its page,
 * it's only for an Administrator, and 404s for an unknown id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const year = yearOf(params.year);
  const entities = context.get(entitiesDataContext);
  const [payrollProvider, holidays] = await Promise.all([
    entities.findPayrollProvider(params.id),
    entities.findPartyHolidays(partyOf(params.id), year),
  ]);
  if (!payrollProvider || !holidays) throw data(null, { status: 404 });
  return {
    holidays,
    years: yearsToOffer(holidays.years, year),
    editable: !payrollProvider.archived,
  };
}

/**
 * Changes the Payroll provider's days as the form says (`writePartyDay`),
 * then shows the tab at the date's year, keeping only the list's search. A
 * refusal is returned, for the `clientAction` to say why, and the tab
 * loads again, as it is now.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const written = await writePartyDay(
    context.get(entitiesDataContext),
    partyOf(params.id),
    await request.formData(),
  );
  if ("refused" in written) return written;
  return redirect(
    `${payrollProvidersPath}/${params.id}/holidays/${written.year}${keepPayrollProviderSearch(url.search)}`,
  );
}

/**
 * Says what it did once it's done, "Added Closure on 24 Dec 2026", or keeps
 * the tab as it was, with an error toast, if it fails. A refusal says why.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastPartyDay(serverAction, request);
}

/**
 * The Payroll provider's Holidays tab: its Country's Holidays and its
 * Region's for one year, beside its Closures and Worked Holidays
 * (`PartyHolidaysTab`), as a Legal Entity's.
 */
export default function PayrollProviderHolidays({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { holidays, years, editable } = loaderData;
  const search = usePayrollProviderSearch();
  return (
    <PartyHolidaysTab
      holidays={holidays}
      years={years}
      editable={editable}
      yearTo={(year) =>
        `${payrollProvidersPath}/${params.id}/holidays/${year}${search}`
      }
    />
  );
}
