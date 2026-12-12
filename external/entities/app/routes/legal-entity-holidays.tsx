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
  worked: "it’s a worked holiday",
  alreadyWorked: "it’s already worked",
  notWorked: "it’s no longer worked",
  closed: "it’s a closure",
  archived: "its legal entity was archived",
  noDate: "choose a date",
} as const;

/**
 * Changes the Legal Entity's days on the form's `date`, as its `intent`
 * and `day` say: adds or removes a Closure, or, of a `holiday`, removes it,
 * adding a Worked Holiday, or restores it, deleting the Worked Holiday.
 * Then shows the tab at the date's year, keeping only the list's search. A
 * refusal, such as a second Closure on one date, is returned, for the
 * `clientAction` to say why, and the tab loads again, as it is now.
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
  const holiday = form.get("day") === "holiday";
  if (
    !(intent === "add" && !holiday) &&
    intent !== "remove" &&
    !(intent === "restore" && holiday)
  ) {
    throw data(null, { status: 400 });
  }
  if (typeof date !== "string" || !isDate(date)) {
    return { refused: refusals.noDate };
  }
  const entities = context.get(entitiesDataContext);
  const party = partyOf(params.id);
  const written =
    intent === "add"
      ? await entities.addClosure(party, {
          date,
          name: typeof name === "string" ? name : null,
        })
      : !holiday
        ? await entities.removeClosure(party, date)
        : intent === "remove"
          ? await entities.addWorkedHoliday(party, date)
          : await entities.removeWorkedHoliday(party, date);
  if (!written.ok) {
    if (written.failure === "notFound") throw data(null, { status: 404 });
    return { refused: refusals[written.failure] };
  }
  return redirect(
    `/entities/${params.id}/holidays/${partsOf(date).year}${keepListSearch(url.search)}`,
  );
}

/**
 * "closure on 24 Dec 2026", or "holiday on 25 Dec 2026", the Closure or
 * Holiday a form names, for its toasts.
 */
const dayIn = (form: FormData) => {
  const date = form.get("date");
  const day = form.get("day") === "holiday" ? "holiday" : "closure";
  return typeof date === "string" && isDate(date)
    ? `${day} on ${formatDate(date)}`
    : day;
};

/** What each intent couldn't do, as a refusal's toast says. */
const failedVerbs = { add: "add", remove: "remove", restore: "restore" };

/**
 * Says what it did once it's done, "Added closure on 24 Dec 2026", or keeps
 * the tab as it was, with an error toast, if it fails. A refusal says why.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, dayIn);
  if (written && typeof written === "object" && "refused" in written) {
    const intent = form.get("intent");
    const verb =
      typeof intent === "string" && Object.hasOwn(failedVerbs, intent)
        ? failedVerbs[intent as keyof typeof failedVerbs]
        : "add";
    toastError(`Couldn’t ${verb} ${dayIn(form)}: ${written.refused}`);
  }
  return written;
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
      yearTo={(year) => `/entities/${params.id}/holidays/${year}${search}`}
    />
  );
}
