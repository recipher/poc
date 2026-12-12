// What the Schedules calendars draw beside the Schedules: the Pay
// group's Parties now, with their Closures and Worked Holidays now (ADR
// 0063), and their Holidays and Working weeks as the Copy holds them now
// (ADR 0059).
import { isCountry } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { effectivePayrollProviderId } from "../lib/pay-groups.ts";
import type { CalendarParty } from "../lib/schedules/calendar.ts";
import type { Calendar, CountryYear } from "../lib/schedules/schedule.ts";

import { operationsTeamPartyOf } from "./operations-teams.server.ts";
import { partyDaysOf } from "./schedule-inputs.server.ts";

/** A Pay group's Parties, and the calendar of their working days. */
export interface ScheduleCalendar {
  parties: CalendarParty[];
  calendar: Calendar;
}

/**
 * The Pay group `payGroupId`'s Parties, in role order (its Legal Entity,
 * its Account, should it have one, its effective Payroll provider, ADR
 * 0050, and its Legal Entity's Operations team, should it have them), each
 * with its name, Country and Region, and the Legal Entity, Account and
 * Payroll provider with their Closures and Worked Holidays of the years
 * `from` to `to`; with the Working weeks set and the Country-years the Copy holds of their Countries for
 * the years `from` to `to`. `undefined` for an unknown id.
 */
export async function scheduleCalendarOf(
  db: Kysely<DB>,
  payGroupId: string,
  { from, to }: { from: number; to: number },
): Promise<ScheduleCalendar | undefined> {
  const row = await db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("accountCopies", "accountCopies.id", "legalEntities.accountId")
    .select([
      "payGroups.payrollProviderId",
      "legalEntities.id as legalEntityId",
      "legalEntities.legalName",
      "legalEntities.country as legalEntityCountry",
      "legalEntities.region as legalEntityRegion",
      "legalEntities.payrollProviderId as legalEntityPayrollProviderId",
      "accountCopies.id as accountId",
      "accountCopies.name as accountName",
      "accountCopies.country as accountCountry",
      "accountCopies.closures as accountClosures",
      "accountCopies.workedHolidays as accountWorkedHolidays",
      "legalEntities.operationsTeamId",
    ])
    .where("payGroups.id", "=", payGroupId)
    .executeTakeFirst();
  if (!row) return undefined;

  const payrollProviderId = effectivePayrollProviderId(
    row,
    row.legalEntityPayrollProviderId,
  );
  const [days, payrollProvider] = await Promise.all([
    partyDaysOf(db, {
      legalEntityId: row.legalEntityId,
      payrollProviderId: payrollProviderId ?? undefined,
      from: `${from}-01-01`,
      to: `${to}-12-31`,
    }),
    payrollProviderId === null
      ? undefined
      : db
          .selectFrom("payrollProviders")
          .select(["id", "name", "country", "region"])
          .where("id", "=", payrollProviderId)
          .executeTakeFirst(),
  ]);
  const parties: CalendarParty[] = [
    {
      party: "legalEntity",
      id: row.legalEntityId,
      name: row.legalName,
      country: row.legalEntityCountry,
      region: row.legalEntityRegion,
      ...days.legalEntity,
    },
  ];
  // An Account's Closures and Worked Holidays come from its Copy, which
  // holds all its years.
  const inYears = (date: string) =>
    date >= `${from}-01-01` && date <= `${to}-12-31`;
  if (
    row.accountId !== null &&
    row.accountName !== null &&
    row.accountCountry !== null &&
    isCountry(row.accountCountry)
  ) {
    parties.push({
      party: "account",
      id: row.accountId,
      name: row.accountName,
      country: row.accountCountry,
      region: null,
      closures: (row.accountClosures ?? []).filter(({ date }) => inYears(date)),
      workedHolidays: (row.accountWorkedHolidays ?? []).filter(inYears),
    });
  }
  if (payrollProvider) {
    parties.push({
      party: "payrollProvider",
      ...payrollProvider,
      ...days.payrollProvider,
    });
  }
  const operationsTeam = await operationsTeamPartyOf(db, row.operationsTeamId);
  if (operationsTeam) {
    parties.push({ party: "operationsTeam", ...operationsTeam });
  }

  const countries = [...new Set(parties.map(({ country }) => country))];
  const [workingWeeks, countryYears] = await Promise.all([
    db
      .selectFrom("workingWeeks")
      .select(["country", "days"])
      .where("removed", "=", false)
      .where("country", "in", countries)
      .execute(),
    db
      .selectFrom("holidayCountryYears")
      .select(["country", "year", "holidays"])
      .where("country", "in", countries)
      .where("year", ">=", from)
      .where("year", "<=", to)
      .execute(),
  ]);
  return {
    parties,
    calendar: { workingWeeks, countryYears: countryYears as CountryYear[] },
  };
}
