// A Party's Holidays tab (ADR 0063): its Country's Holidays, and its
// Region's, as Entities' Copy holds them, beside its own Closures, each
// Holiday it works marked so, with its Worked Holidays on no Holiday's
// date. Kept for any Party with days of its own that Entities keeps, by
// `PartyRef`: each is a Change in its Party's History.
import { newId, type Author, type Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import { writeThenDrain, type Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { ulid } from "../lib/ulid.ts";
import { updatedBy } from "./writes.server.ts";

const partyTables = {
  legalEntity: {
    table: "legalEntities",
    record: "legal-entity",
    column: "legalEntityId",
  },
  payrollProvider: {
    table: "payrollProviders",
    record: "payroll-provider",
    column: "payrollProviderId",
  },
} as const;

type PartyColumn = (typeof partyTables)[keyof typeof partyTables]["column"];

const partyColumn = ({ party, id }: PartyRef) =>
  ({ [partyTables[party].column]: id }) as Partial<Record<PartyColumn, string>>;

/**
 * A write's outcome, as `Result` gives it for `Failure`, for a generic
 * `Failure`: `Result` is a conditional type, which TypeScript can't resolve
 * while `Failure` is a type parameter, so nothing is assignable to it.
 */
type Written<Value, Failure extends string> =
  { ok: true; value: Value } | { ok: false; failure: Failure };

export type PartyKind = keyof typeof partyTables;

export interface PartyRef {
  party: PartyKind;
  id: string;
}

export interface Closure {
  date: string;
  name: string | null;
}

export type PartyDay =
  | {
      kind: "holiday";
      name: string;
      date: string;
      observed: string | null;
      region: string | null;
      worked: boolean;
    }
  | ({ kind: "closure" } & Closure)
  | { kind: "worked-holiday"; date: string };

export interface PartyHolidays {
  country: Country;
  region: string | null;
  year: number;
  held: boolean;
  days: PartyDay[];
  years: number[];
}

export type AddClosureResult = Result<
  Closure,
  "notFound" | "archived" | "alreadyClosed" | "worked"
>;

export type RemoveClosureResult = Result<
  Closure,
  "notFound" | "archived" | "notClosed"
>;

export type AddWorkedHolidayResult = Result<
  string,
  "notFound" | "archived" | "alreadyWorked" | "closed"
>;

export type RemoveWorkedHolidayResult = Result<
  string,
  "notFound" | "archived" | "notWorked"
>;

export interface PartyHolidaysData {
  findPartyHolidays(
    party: PartyRef,
    year: number,
  ): Promise<PartyHolidays | undefined>;
  addClosure(party: PartyRef, closure: Closure): Promise<AddClosureResult>;
  removeClosure(party: PartyRef, date: string): Promise<RemoveClosureResult>;
  addWorkedHoliday(
    party: PartyRef,
    date: string,
  ): Promise<AddWorkedHolidayResult>;
  removeWorkedHoliday(
    party: PartyRef,
    date: string,
  ): Promise<RemoveWorkedHolidayResult>;
}

export type DaysBefore =
  { closures: Closure[] } | { workedHolidays: { date: string }[] };

export type AnnounceDays = (
  trx: Transaction<DB>,
  party: PartyRef,
  before: DaysBefore,
) => Promise<void>;

export function createPartyHolidaysData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent>,
  announce: AnnounceDays,
): PartyHolidaysData {
  const closuresOf = (db: Kysely<DB>, { party, id }: PartyRef) =>
    db
      .selectFrom("closures")
      .select(["date", "name"])
      .where(partyTables[party].column, "=", id);

  const workedHolidaysOf = (db: Kysely<DB>, { party, id }: PartyRef) =>
    db
      .selectFrom("workedHolidays")
      .select("date")
      .where(partyTables[party].column, "=", id);

  async function writingDay<Value, Refusal extends string>(
    party: PartyRef,
    field: "closure" | "workedHoliday",
    write: (
      trx: Transaction<DB>,
    ) => Promise<
      | { before: Value | null; after: Value | null; value: Value }
      | { refused: Refusal }
    >,
  ): Promise<Written<Value, "notFound" | "archived" | Refusal>> {
    type Outcome = Written<Value, "notFound" | "archived" | Refusal>;
    if (!ulid.test(party.id)) {
      return { ok: false, failure: "notFound" };
    }
    const { table, record } = partyTables[party.party];
    return writeThenDrain(db, publisher, async (trx): Promise<Outcome> => {
      const current = await trx
        .selectFrom(table)
        .select(["version", "archived"])
        .where("id", "=", party.id)
        .forUpdate()
        .executeTakeFirst();
      if (!current) return { ok: false, failure: "notFound" };
      if (current.archived) return { ok: false, failure: "archived" };
      const listBefore: DaysBefore =
        field === "closure"
          ? {
              closures: await closuresOf(trx, party).orderBy("date").execute(),
            }
          : {
              workedHolidays: await workedHolidaysOf(trx, party)
                .orderBy("date")
                .execute(),
            };
      const written = await write(trx);
      if ("refused" in written) {
        return { ok: false, failure: written.refused };
      }
      const row = await trx
        .updateTable(table)
        .set(updatedBy(author))
        .where("id", "=", party.id)
        .returning("version")
        .executeTakeFirstOrThrow();
      await addChange(trx, {
        record,
        kind: "edited",
        by: author,
        before: {
          id: party.id,
          version: current.version,
          [field]: written.before,
        },
        after: {
          id: party.id,
          version: row.version,
          [field]: written.after,
        },
      });
      await announce(trx, party, listBefore);
      return { ok: true, value: written.value };
    });
  }

  return {
    async findPartyHolidays(party, year) {
      if (!ulid.test(party.id)) return undefined;
      const place = await db
        .selectFrom(partyTables[party.party].table)
        .select(["country", "region"])
        .where("id", "=", party.id)
        .executeTakeFirst();
      if (!place) return undefined;
      const { country, region } = place;
      // A Holiday's Observed date may fall in the year either side of its
      // date, so a Worked Holiday is matched to the Holidays of all three.
      const [countryYears, closures, workedHolidays, heldYears, dayYears] =
        await Promise.all([
          db
            .selectFrom("holidayCountryYears")
            .select(["year", "holidays"])
            .where("country", "=", country)
            .where("year", ">=", year - 1)
            .where("year", "<=", year + 1)
            .execute(),
          closuresOf(db, party)
            .where("date", ">=", `${year}-01-01`)
            .where("date", "<=", `${year}-12-31`)
            .execute(),
          workedHolidaysOf(db, party)
            .where("date", ">=", `${year - 1}-01-01`)
            .where("date", "<=", `${year + 1}-12-31`)
            .execute(),
          db
            .selectFrom("holidayCountryYears")
            .select("year")
            .where("country", "=", country)
            .execute(),
          closuresOf(db, party)
            .clearSelect()
            .select(sql<number>`extract(year from date)::int`.as("year"))
            .union(
              workedHolidaysOf(db, party)
                .clearSelect()
                .select(sql<number>`extract(year from date)::int`.as("year")),
            )
            .execute(),
        ]);
      const kept = ({ regions }: { regions: readonly string[] }) =>
        regions.length === 0 || (region !== null && regions.includes(region));
      const worked = new Set(workedHolidays.map(({ date }) => date));
      const offDays = new Set(
        countryYears
          .flatMap(({ holidays }) => holidays)
          .filter(kept)
          .map(({ date, observed }) => observed ?? date),
      );
      const countryYear = countryYears.find((each) => each.year === year);
      const days: PartyDay[] = [
        ...(countryYear?.holidays ?? [])
          .filter(kept)
          .map(({ name, date, observed, regions }): PartyDay => ({
            kind: "holiday",
            name,
            date,
            observed: observed ?? null,
            region: regions.length === 0 ? null : region,
            worked: worked.has(observed ?? date),
          })),
        ...closures.map((closure): PartyDay => ({
          kind: "closure",
          ...closure,
        })),
        ...[...worked]
          .filter((date) => date.startsWith(`${year}-`) && !offDays.has(date))
          .map((date): PartyDay => ({ kind: "worked-holiday", date })),
      ];
      return {
        country,
        region,
        year,
        held: countryYear !== undefined,
        // Stable, so a date's Holidays stay before its Closure or Worked
        // Holiday.
        days: days.sort((a, b) => a.date.localeCompare(b.date)),
        years: [
          ...new Set([...heldYears, ...dayYears].map(({ year }) => year)),
        ].sort((a, b) => a - b),
      };
    },

    addClosure(party, { date, name }) {
      const closure = { date, name: name?.trim() || null };
      return writingDay<Closure, "alreadyClosed" | "worked">(
        party,
        "closure",
        async (trx) => {
          const [existing, worked] = await Promise.all([
            closuresOf(trx, party).where("date", "=", date).executeTakeFirst(),
            workedHolidaysOf(trx, party)
              .where("date", "=", date)
              .executeTakeFirst(),
          ]);
          if (existing) return { refused: "alreadyClosed" };
          if (worked) return { refused: "worked" };
          await trx
            .insertInto("closures")
            .values({
              id: newId(),
              ...partyColumn(party),
              ...closure,
              createdBy: author,
            })
            .execute();
          return { before: null, after: closure, value: closure };
        },
      );
    },

    removeClosure(party, date) {
      return writingDay<Closure, "notClosed">(party, "closure", async (trx) => {
        const removed = await trx
          .deleteFrom("closures")
          .where(partyTables[party.party].column, "=", party.id)
          .where("date", "=", date)
          .returning(["date", "name"])
          .executeTakeFirst();
        if (!removed) return { refused: "notClosed" };
        return { before: removed, after: null, value: removed };
      });
    },

    addWorkedHoliday(party, date) {
      return writingDay<string, "alreadyWorked" | "closed">(
        party,
        "workedHoliday",
        async (trx) => {
          const [existing, closed] = await Promise.all([
            workedHolidaysOf(trx, party)
              .where("date", "=", date)
              .executeTakeFirst(),
            closuresOf(trx, party).where("date", "=", date).executeTakeFirst(),
          ]);
          if (existing) return { refused: "alreadyWorked" };
          if (closed) return { refused: "closed" };
          await trx
            .insertInto("workedHolidays")
            .values({
              id: newId(),
              ...partyColumn(party),
              date,
              createdBy: author,
            })
            .execute();
          return { before: null, after: date, value: date };
        },
      );
    },

    removeWorkedHoliday(party, date) {
      return writingDay<string, "notWorked">(
        party,
        "workedHoliday",
        async (trx) => {
          const removed = await trx
            .deleteFrom("workedHolidays")
            .where(partyTables[party.party].column, "=", party.id)
            .where("date", "=", date)
            .returning("date")
            .executeTakeFirst();
          if (!removed) return { refused: "notWorked" };
          return { before: date, after: null, value: date };
        },
      );
    },
  };
}
