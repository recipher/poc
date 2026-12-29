import { data, redirect } from "react-router";

import { PartyHolidaysTab } from "../components/party-holidays";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import { seenAs } from "../data/legal-entity-access.server";
import {
  isAdministrator,
  notPermitted,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { requireLegalEntityView } from "../lib/legal-entity-access.server";
import {
  toastPartyDay,
  writePartyDay,
  yearOf,
  yearsToOffer,
} from "../lib/party-holidays-form";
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
  const { whole, payrollProvider } = seenAs(
    await requireLegalEntityView(context, {
      id: legalEntity.id,
      accountId: legalEntity.belongsTo?.id ?? null,
    }),
  );
  if (!whole && !payrollProvider) notPermitted();
  const [holidays, administrator] = await Promise.all([
    entities.findPartyHolidays(partyOf(params.id), year),
    isAdministrator(context),
  ]);
  if (!holidays) throw data(null, { status: 404 });
  return {
    holidays,
    years: yearsToOffer(holidays.years, year),
    editable: administrator && !legalEntity.archived,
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
    await request.formData(),
  );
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
  params,
}: Route.ComponentProps) {
  const { holidays, years, editable } = loaderData;
  const search = useListSearch();
  return (
    <PartyHolidaysTab
      holidays={holidays}
      years={years}
      editable={editable}
      yearTo={(year) =>
        `${legalEntitiesPath}/${params.id}/holidays/${year}${search}`
      }
    />
  );
}
