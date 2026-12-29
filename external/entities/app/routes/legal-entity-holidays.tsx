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

/** The Legal Entity with `id`, as the Party whose days these are. */
const partyOf = (id: string): PartyRef => ({ party: "legalEntity", id });

/**
 * The Legal Entity's Holidays and Closures in `:year`, the current year by
 * default, the years to offer (those it has Holidays or Closures in, and
 * this year, next year and the one shown), and whether they can be
 * changed: only by an Administrator, and not while it's Archived. Its page
 * 404s for an unknown id first, and is Not permitted to whoever may not
 * view the Legal Entity, or sees it only as their Employer of record: a
 * Payroll provider's members see them (ADR 0110).
 */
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

/**
 * Changes the Legal Entity's days as the form says (`writePartyDay`), then
 * shows the tab at the date's year, keeping only the list's search. A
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
    `${legalEntitiesPath}/${params.id}/holidays/${written.year}${keepListSearch(url.search)}`,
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
 * The Legal Entity's Holidays tab: its Country's Holidays and its
 * Region's for one year, beside its Closures and Worked Holidays
 * (`PartyHolidaysTab`).
 */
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
