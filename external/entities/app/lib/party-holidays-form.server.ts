import { checkClosure } from "@poc/ui/lib/closure";
import { data } from "react-router";

import type { EntitiesData } from "../data/legal-entities.server";
import type { PartyRef } from "../data/party-holidays.server";
import { readForm } from "./form-values.server";
import { partsOf } from "./schedules/days";
import { todayInUtc } from "./schedules/pay-periods";

export function yearOf(param: string | undefined) {
  if (param === undefined) return partsOf(todayInUtc()).year;
  if (!/^\d{4}$/.test(param)) throw data(null, { status: 404 });
  return Number(param);
}

export function yearsToOffer(years: readonly number[], year: number) {
  const now = partsOf(todayInUtc()).year;
  return [...new Set([...years, now, now + 1, year])].sort((a, b) => a - b);
}

const partyNames = {
  legalEntity: "Legal Entity",
  payrollProvider: "Payroll provider",
} satisfies Record<PartyRef["party"], string>;

/** Why a Closure can't be added on its date, which the User can put right. */
const dateErrors = {
  alreadyClosed: "It’s already a Closure",
  worked: "It’s a Worked Holiday",
} as const;

/** Why anything else can't be done, as its toast says. */
const refusalsOf = (party: PartyRef["party"]) =>
  ({
    notClosed: "it’s no longer a Closure",
    alreadyWorked: "it’s already worked",
    closed: "it’s a Closure",
    notWorked: "it’s no longer worked",
    archived: `its ${partyNames[party]} was Archived`,
  }) as const;

/**
 * Changes `party`'s days on the form's `date`, as its `intent` and `day` say
 * (`ClosuresAndHolidays`): adds or removes a Closure, or removes a Holiday, adding
 * a Worked Holiday, or restores it. Gives the date's year to show next, or:
 *
 * - `invalid`, a 400 with what was typed, for a Closure refused for its date
 * - `refused`, why anything else can't be done, for the `clientAction` to say
 *
 * A 400 for a form it doesn't know, and a 404 for an unknown Party.
 */
export async function writePartyDay(
  entities: EntitiesData,
  party: PartyRef,
  request: Request,
) {
  const { values, invalid } = await readForm(request);
  const { intent, day, date = "", name = "" } = values;
  const adds = intent === "add" && day === "closure";
  const errors = checkClosure({ date });
  if (adds && errors.date) return { invalid: invalid(errors) };
  const writes = {
    "add closure": () => entities.addClosure(party, { date, name }),
    "remove closure": () => entities.removeClosure(party, date),
    "remove holiday": () => entities.addWorkedHoliday(party, date),
    "restore holiday": () => entities.removeWorkedHoliday(party, date),
  };
  const asked = `${intent} ${day}`;
  if (!Object.hasOwn(writes, asked) || errors.date) {
    throw data(null, { status: 400 });
  }
  const written = await writes[asked as keyof typeof writes]();
  if (written.ok) return { year: partsOf(date).year };
  const { failure } = written;
  if (failure === "notFound") throw data(null, { status: 404 });
  return failure === "alreadyClosed" || failure === "worked"
    ? { invalid: invalid({ date: dateErrors[failure] }) }
    : { refused: refusalsOf(party.party)[failure] };
}
