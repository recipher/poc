import { invalidIn } from "@poc/ui/react-router";
import { data, redirect } from "react-router";

import { PartyHolidaysTab } from "../components/party-holidays";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import { seenAs } from "../data/legal-entity-access.server";
import { notPermitted } from "../lib/fga.server";
import {
  requireLegalEntityManager,
  requireLegalEntityView,
} from "../lib/legal-entity-access.server";
import {
  writePartyDay,
  yearOf,
  yearsToOffer,
} from "../lib/party-holidays-form.server";
import { toastPartyDay } from "../lib/party-holidays-toasts";
import {
  keepListSearch,
  legalEntitiesPath,
  useListSearch,
} from "../lib/search";

import type { Route } from "./+types/legal-entity-holidays";

const partyOf = (id: string): PartyRef => ({ party: "legalEntity", id });

export async function loader({ params, context }: Route.LoaderArgs) {
  const year = yearOf(params.year);
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const { whole, manages, payrollProvider } = seenAs(
    await requireLegalEntityView(context, {
      id: legalEntity.id,
      accountId: legalEntity.belongsTo?.id ?? null,
    }),
  );
  if (!whole && !payrollProvider) notPermitted();
  const holidays = await entities.findPartyHolidays(partyOf(params.id), year);
  if (!holidays) throw data(null, { status: 404 });
  return {
    holidays,
    years: yearsToOffer(holidays.years, year),
    editable: manages && !legalEntity.archived,
  };
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireLegalEntityManager(context, params.id, { mutation: true });
  const written = await writePartyDay(
    context.get(entitiesDataContext),
    partyOf(params.id),
    request,
  );
  if ("invalid" in written) return written.invalid;
  if ("refused" in written) return written;
  return redirect(
    `${legalEntitiesPath}/${params.id}/holidays/${written.year}${keepListSearch(url.search)}`,
  );
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastPartyDay(serverAction, request);
}

export default function LegalEntityHolidays({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  const { holidays, years, editable } = loaderData;
  const search = useListSearch();
  return (
    <PartyHolidaysTab
      // A Closure half written is this record's, not the next one opened.
      key={params.id}
      invalid={invalidIn(actionData)}
      holidays={holidays}
      years={years}
      editable={editable}
      yearTo={(year) =>
        `${legalEntitiesPath}/${params.id}/holidays/${year}${search}`
      }
    />
  );
}
