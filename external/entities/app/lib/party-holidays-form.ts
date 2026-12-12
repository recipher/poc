// What a Party's Holidays tab does with its forms, the same for each Party
// that has one (ADR 0063): a Legal Entity's and a Payroll provider's.
import { toastError } from "@poc/ui/components/sonner";
import { formatDate, isDate } from "@poc/ui/lib/date";
import { data } from "react-router";

import type { EntitiesData } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import { partsOf } from "./schedules/days";
import { todayInUtc } from "./schedules/pay-periods";
import { toastSubmission } from "./submission-toast";

/**
 * The year a `:year` param names, the current year when there's none, or
 * a 404 for one that isn't four digits.
 */
export function yearOf(param: string | undefined) {
  if (param === undefined) return partsOf(todayInUtc()).year;
  if (!/^\d{4}$/.test(param)) throw data(null, { status: 404 });
  return Number(param);
}

/**
 * The years a tab offers: those its Party has Holidays, Closures or Worked
 * Holidays in, this year, next year and `year`, the one shown, in order.
 */
export function yearsToOffer(years: readonly number[], year: number) {
  const now = partsOf(todayInUtc()).year;
  return [...new Set([...years, now, now + 1, year])].sort((a, b) => a - b);
}

/** The kind of Party, as a refusal names it. */
const partyNames = {
  legalEntity: "Legal Entity",
  payrollProvider: "Payroll provider",
} satisfies Record<PartyRef["party"], string>;

/** Why each refusal can't be done, as its toast says, of `party`. */
const refusalsOf = (party: PartyRef["party"]) =>
  ({
    alreadyClosed: "it’s already a Closure",
    notClosed: "it’s no longer a Closure",
    worked: "it’s a Worked Holiday",
    alreadyWorked: "it’s already worked",
    notWorked: "it’s no longer worked",
    closed: "it’s a Closure",
    archived: `its ${partyNames[party]} was archived`,
    noDate: "choose a date",
  }) as const;

/**
 * Changes `party`'s days on the form's `date`, as its `intent` and `day`
 * say: adds or removes a Closure, or, of a `holiday`, removes it, adding a
 * Worked Holiday, or restores it, deleting the Worked Holiday. Gives the
 * date's year to show next, or a refusal, such as a second Closure on one
 * date, for the `clientAction` to say why. A 400 for a form it doesn't
 * know, and a 404 for an unknown Party.
 */
export async function writePartyDay(
  entities: EntitiesData,
  party: PartyRef,
  form: FormData,
): Promise<{ year: number } | { refused: string }> {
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
  const refusals = refusalsOf(party.party);
  if (typeof date !== "string" || !isDate(date)) {
    return { refused: refusals.noDate };
  }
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
  return { year: partsOf(date).year };
}

/**
 * "Closure on 24 Dec 2026", or "Holiday on 25 Dec 2026", the Closure or
 * Holiday a form names, for its toasts.
 */
const dayIn = (form: FormData) => {
  const date = form.get("date");
  const day = form.get("day") === "holiday" ? "Holiday" : "Closure";
  return typeof date === "string" && isDate(date)
    ? `${day} on ${formatDate(date)}`
    : day;
};

/** What each intent couldn't do, as a refusal's toast says. */
const failedVerbs = { add: "add", remove: "remove", restore: "restore" };

/**
 * A tab's `clientAction`: says what it did once it's done, "Added Closure
 * on 24 Dec 2026", or keeps the tab as it was, with an error toast, if it
 * fails. A refusal says why.
 */
export async function toastPartyDay<T>(
  serverAction: () => Promise<T>,
  request: Request,
) {
  const form = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, dayIn);
  if (written && typeof written === "object" && "refused" in written) {
    const intent = form.get("intent");
    const verb =
      typeof intent === "string" && Object.hasOwn(failedVerbs, intent)
        ? failedVerbs[intent as keyof typeof failedVerbs]
        : "add";
    toastError(`Couldn’t ${verb} ${dayIn(form)}: ${String(written.refused)}`);
  }
  return written;
}
