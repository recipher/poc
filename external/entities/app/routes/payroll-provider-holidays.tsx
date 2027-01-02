import { invalidIn } from "@poc/ui/react-router";
import { data, redirect } from "react-router";

import { PartyHolidaysTab } from "../components/party-holidays";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import {
  writePartyDay,
  yearOf,
  yearsToOffer,
} from "../lib/party-holidays-form.server";
import { toastPartyDay } from "../lib/party-holidays-toasts";
import {
  keepPayrollProviderSearch,
  payrollProvidersPath,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";

import type { Route } from "./+types/payroll-provider-holidays";

const partyOf = (id: string): PartyRef => ({ party: "payrollProvider", id });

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
    request,
  );
  if ("invalid" in written) return written.invalid;
  if ("refused" in written) return written;
  return redirect(
    `${payrollProvidersPath}/${params.id}/holidays/${written.year}${keepPayrollProviderSearch(url.search)}`,
  );
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastPartyDay(serverAction, request);
}

export default function PayrollProviderHolidays({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { holidays, years, editable } = loaderData;
  const search = usePayrollProviderSearch();
  return (
    <PartyHolidaysTab
      // A Closure half written is this record's, not the next one opened.
      key={params.id}
      invalid={invalidIn(actionData)}
      holidays={holidays}
      years={years}
      editable={editable}
      yearTo={(year) =>
        `${payrollProvidersPath}/${params.id}/holidays/${year}${search}`
      }
    />
  );
}
