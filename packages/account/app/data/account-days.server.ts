// An Account's own days (ADR 0063): its Closures and Worked Holidays, and
// its Holidays tab, which lists them beside its Country's Holidays from
// Account's Copy of Country-years. Written by `createAccountData`, as a
// Change to the Account.
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

export interface Closure {
  date: string;
  name: string | null;
}

export interface WorkedHoliday {
  date: string;
}

export interface AccountDays {
  closures: Closure[];
  workedHolidays: WorkedHoliday[];
}

/**
 * One row of an Account's Holidays tab:
 *
 * - `holiday`: one its whole Country keeps, by its name, date and Observed
 *   date if it has one, `worked` if the Account has a Worked Holiday on the
 *   day it's taken (its Observed date, else its date);
 * - `workedHoliday`: a Worked Holiday on a date no Holiday is taken, as
 *   when its Holiday has since been Removed, Dropped or moved;
 * - `closure`: one of its Closures.
 */
export type AccountDay =
  | {
      kind: "holiday";
      name: string;
      date: string;
      observed: string | null;
      worked: boolean;
    }
  | { kind: "workedHoliday"; date: string }
  | ({ kind: "closure" } & Closure);

export interface AccountHolidays {
  country: Country;
  year: number;
  /**
   * Whether the Copy holds the Country-year: one held with no Holidays is,
   * one not yet announced isn't.
   */
  held: boolean;
  days: AccountDay[];
  years: number[];
}

const takenOn = ({
  date,
  observed,
}: {
  date: string;
  observed?: string | null;
}) => observed ?? date;

export interface NamedWorkedHoliday extends WorkedHoliday {
  holiday: string | null;
}

export function ownDays({ days }: Pick<AccountHolidays, "days">): {
  closures: Closure[];
  workedHolidays: NamedWorkedHoliday[];
} {
  return {
    closures: days.flatMap((day) =>
      day.kind === "closure" ? [{ date: day.date, name: day.name }] : [],
    ),
    workedHolidays: days
      .flatMap((day): NamedWorkedHoliday[] =>
        day.kind === "workedHoliday"
          ? [{ date: day.date, holiday: null }]
          : day.kind === "holiday" && day.worked
            ? [{ date: takenOn(day), holiday: day.name }]
            : [],
      )
      // The tab's rows are by each Holiday's date, not the day it's taken.
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export async function daysOf(db: Kysely<DB>, id: string): Promise<AccountDays> {
  const [closures, workedHolidays] = await Promise.all([
    db
      .selectFrom("accountClosures")
      .select(["date", "name"])
      .where("accountId", "=", id)
      .orderBy("date")
      .execute(),
    db
      .selectFrom("accountWorkedHolidays")
      .select("date")
      .where("accountId", "=", id)
      .orderBy("date")
      .execute(),
  ]);
  return { closures, workedHolidays };
}

export async function findAccountHolidays(
  db: Kysely<DB>,
  id: string,
  year: number,
): Promise<AccountHolidays | undefined> {
  const account = await db
    .selectFrom("accounts")
    .select("country")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!account) return undefined;
  const { country } = account;
  const inYear = (date: string) => date.startsWith(`${year}-`);
  // A Holiday's Observed date may fall in the year either side of its
  // date, so a Worked Holiday is matched to the Holidays of all three.
  const [countryYears, heldYears, { closures, workedHolidays }] =
    await Promise.all([
      db
        .selectFrom("holidayCountryYears")
        .select(["year", "holidays"])
        .where("country", "=", country)
        .where("year", ">=", year - 1)
        .where("year", "<=", year + 1)
        .execute(),
      db
        .selectFrom("holidayCountryYears")
        .select("year")
        .where("country", "=", country)
        .execute(),
      daysOf(db, id),
    ]);
  const wholeCountry = ({ regions }: { regions: readonly string[] }) =>
    regions.length === 0;
  const countryYear = countryYears.find((each) => each.year === year);
  const holidays = (countryYear?.holidays ?? []).filter(wholeCountry);
  const worked = new Set(workedHolidays.map(({ date }) => date));
  const taken = new Set(
    countryYears
      .flatMap(({ holidays }) => holidays)
      .filter(wholeCountry)
      .map(takenOn),
  );
  const days: AccountDay[] = [
    ...holidays.map((holiday): AccountDay => ({
      kind: "holiday",
      name: holiday.name,
      date: holiday.date,
      observed: holiday.observed ?? null,
      worked: worked.has(takenOn(holiday)),
    })),
    ...workedHolidays
      .filter(({ date }) => inYear(date) && !taken.has(date))
      .map(({ date }): AccountDay => ({ kind: "workedHoliday", date })),
    ...closures
      .filter(({ date }) => inYear(date))
      .map((closure): AccountDay => ({ kind: "closure", ...closure })),
  ];
  const ownYears = [...closures, ...workedHolidays].map(({ date }) =>
    Number(date.slice(0, 4)),
  );
  return {
    country,
    year,
    held: countryYear !== undefined,
    // Stable, so a date's Holiday stays before its Closure.
    days: days.sort((a, b) => a.date.localeCompare(b.date)),
    years: [
      ...new Set([...heldYears.map(({ year }) => year), ...ownYears]),
    ].sort((a, b) => a - b),
  };
}
