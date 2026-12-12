import { toastError } from "@poc/ui/components/sonner";
import { formatDate, isDate } from "@poc/ui/lib/date";
import { data, redirect } from "react-router";

import { PartyHolidaysTab } from "../components/party-holidays";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import {
  isAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { requireLegalEntityViewable } from "../lib/legal-entity-access.server";
import { partsOf } from "../lib/schedules/days";
import { todayInUtc } from "../lib/schedules/pay-periods";
import { keepListSearch, useListSearch } from "../lib/search";
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-holidays";

/**
 * The year a `:year` param names, the current year when there's none, or
 * a 404 for one that isn't four digits.
 */
function yearOf(param: string | undefined) {
  if (param === undefined) return partsOf(todayInUtc()).year;
  if (!/^\d{4}$/.test(param)) throw data(null, { status: 404 });
  return Number(param);
}

/** The Legal Entity with `id`, as the Party whose days these are. */
const partyOf = (id: string): PartyRef => ({ party: "legalEntity", id });

/**
 * The Legal Entity's Holidays and Closures in `:year`, the current year by
 * default, the years to offer (those it has Holidays or Closures in, and
 * this year, next year and the one shown), and whether they can be
 * changed: only by an Administrator, and not while it's Archived. Its page
 * 404s for an unknown id first, and is Not permitted to whoever may not
 * view the Legal Entity.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const year = yearOf(params.year);
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  await requireLegalEntityViewable(context, legalEntity.belongsTo?.id ?? null);
  const [holidays, administrator] = await Promise.all([
    entities.findPartyHolidays(partyOf(params.id), year),
    isAdministrator(context),
  ]);
  if (!holidays) throw data(null, { status: 404 });
  const now = partsOf(todayInUtc()).year;
  return {
    holidays,
    years: [...new Set([...holidays.years, now, now + 1, year])].sort(
      (a, b) => a - b,
    ),
    editable: administrator && !legalEntity.archived,
  };
}

/** Why each refusal can't be done, as its toast says. */
const refusals = {
  alreadyClosed: "it’s already a closure",
  notClosed: "it’s no longer a closure",
  archived: "its legal entity was archived",
  noDate: "choose a date",
} as const;

/**
 * Adds or removes the Legal Entity's Closure on the form's `date`, as its
 * `intent` says, then shows the tab at the Closure's year, keeping only the
 * list's search. A refusal, such as a second Closure on one date, is
 * returned, for the `clientAction` to say why, and the tab loads again, as
 * it is now.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const date = form.get("date");
  const name = form.get("name");
  if (intent !== "add" && intent !== "remove") {
    throw data(null, { status: 400 });
  }
  if (typeof date !== "string" || !isDate(date)) {
    return { refused: refusals.noDate };
  }
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "add"
      ? await entities.addClosure(partyOf(params.id), {
          date,
          name: typeof name === "string" ? name : null,
        })
      : await entities.removeClosure(partyOf(params.id), date);
  if (!written.ok) {
    if (written.failure === "notFound") throw data(null, { status: 404 });
    return { refused: refusals[written.failure] };
  }
  return redirect(
    `/entities/${params.id}/holidays/${partsOf(date).year}${keepListSearch(url.search)}`,
  );
}

/** "closure on 24 Dec 2026", the Closure a form names, for its toasts. */
const closureIn = (form: FormData) => {
  const date = form.get("date");
  return typeof date === "string" && isDate(date)
    ? `closure on ${formatDate(date)}`
    : "closure";
};

/**
 * Says what it did once it's done, "Added closure on 24 Dec 2026", or keeps
 * the tab as it was, with an error toast, if it fails. A refusal says why.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, closureIn);
  if (written && typeof written === "object" && "refused" in written) {
    const verb = form.get("intent") === "remove" ? "remove" : "add";
    toastError(`Couldn’t ${verb} ${closureIn(form)}: ${written.refused}`);
  }
  return written;
}

/**
 * The Legal Entity's Holidays tab: its Country's Holidays and its
 * Region's for one year, beside its Closures (`PartyHolidaysTab`).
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
      yearTo={(year) => `/entities/${params.id}/holidays/${year}${search}`}
    />
  );
}
