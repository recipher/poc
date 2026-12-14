// A Party's Holidays tab (ADR 0063): its Country's Holidays, and its
// Region's, as Entities' Copy holds them, beside its own Closures, each
// Holiday it works marked so, with its Worked Holidays on no Holiday's
// date. Kept for any Party with days of its own that Entities keeps, by
// `PartyRef`: each is a Change in its Party's History.
import { newId, type Author, type Result } from "@poc/db";
import { addChange } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { ulid } from "../lib/ulid.ts";
import { updatedBy } from "./writes.server.ts";

/**
 * Where each kind of Party with Closures and Worked Holidays is kept: its
 * table, its record kind in the History, and the column of `closures` and
 * of `workedHolidays` naming it.
 */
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

/** The column of `closures` and `workedHolidays` naming their Party. */
type PartyColumn = (typeof partyTables)[keyof typeof partyTables]["column"];

/** `party`'s column, naming it, for a row of `closures` or `workedHolidays`. */
const partyColumn = ({ party, id }: PartyRef) =>
  ({ [partyTables[party].column]: id }) as Partial<Record<PartyColumn, string>>;

/**
 * A write's outcome, as `Result` gives it for `Failure`, for a generic
 * `Failure`: `Result` is a conditional type, which TypeScript can't resolve
 * while `Failure` is a type parameter, so nothing is assignable to it.
 */
type Written<Value, Failure extends string> =
  { ok: true; value: Value } | { ok: false; failure: Failure };

/** A kind of Party that has Closures and Worked Holidays of its own in Entities. */
export type PartyKind = keyof typeof partyTables;

/** One Party, by its kind and id. */
export interface PartyRef {
  party: PartyKind;
  id: string;
}

/** A Closure: a date its Party doesn't work, named or not. */
export interface Closure {
  date: string;
  name: string | null;
}

/**
 * One row of a Party's Holidays tab: a Holiday it keeps, by its name,
 * date, Observed date if it has one, Region (`null` for one the whole
 * Country keeps), and whether the Party works it, having a Worked Holiday
 * on its Observed date, or else its date; one of its Closures; or one of
 * its Worked Holidays on a date with no Holiday it keeps, as when its
 * Holiday was since Removed, Dropped or moved.
 */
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

/** A Party's Holidays and Closures for one year. */
export interface PartyHolidays {
  country: Country;
  region: string | null;
  year: number;
  /**
   * Whether the Copy holds the Country-year: one held with no Holidays is,
   * one not yet announced isn't.
   */
  held: boolean;
  /** The year's Holidays and Closures, by date, a date's Holidays first. */
  days: PartyDay[];
  /**
   * The years to offer, in order: those the Copy holds of its Country and
   * those it has Closures or Worked Holidays in.
   */
  years: number[];
}

/**
 * What adding a Closure did: listed it, or refused it for an unknown Party
 * (`notFound`), an Archived one (`archived`), a date that already is one
 * of its Closures (`alreadyClosed`), or one of its Worked Holidays
 * (`worked`).
 */
export type AddClosureResult = Result<
  Closure,
  "notFound" | "archived" | "alreadyClosed" | "worked"
>;

/**
 * What removing a Closure did: deleted it, giving what it was, or refused
 * it for an unknown Party (`notFound`), an Archived one (`archived`), or a
 * date that isn't one of its Closures (`notClosed`).
 */
export type RemoveClosureResult = Result<
  Closure,
  "notFound" | "archived" | "notClosed"
>;

/**
 * What adding a Worked Holiday did: gave its date, or refused it for an
 * unknown Party (`notFound`), an Archived one (`archived`), a date that
 * already is one of its Worked Holidays (`alreadyWorked`), or one of its
 * Closures (`closed`).
 */
export type AddWorkedHolidayResult = Result<
  string,
  "notFound" | "archived" | "alreadyWorked" | "closed"
>;

/**
 * What removing a Worked Holiday did: gave its date, or refused it for an
 * unknown Party (`notFound`), an Archived one (`archived`), or a date that
 * isn't one of its Worked Holidays (`notWorked`).
 */
export type RemoveWorkedHolidayResult = Result<
  string,
  "notFound" | "archived" | "notWorked"
>;

/** What Entities' loaders read and its actions write of Parties' days. */
export interface PartyHolidaysData {
  /**
   * `party`'s Holidays and Closures in `year`: its Country's Holidays for
   * the whole Country and, if it has one, its Region, as the Copy holds
   * them (only those that count: none Removed or Dropped), each marked
   * whether it works it, and its Closures, and its Worked Holidays on no
   * such Holiday's Observed date or date, whether or not the Copy holds
   * the year. `undefined` for an unknown or malformed id.
   */
  findPartyHolidays(
    party: PartyRef,
    year: number,
  ): Promise<PartyHolidays | undefined>;
  /**
   * Adds a Closure to `party` on `closure.date`, an ISO date, past ones
   * included, named if `closure.name` isn't blank, by the User. It and an
   * Edited Change of its Party, of `closure` from `null`, commit together,
   * a version on. The Party's row is locked first, so of two Closures on
   * one date at once, the second is refused, as is one on a date that's
   * one of its Worked Holidays. Refused too for an Archived Party, which
   * is read-only.
   */
  addClosure(party: PartyRef, closure: Closure): Promise<AddClosureResult>;
  /**
   * Deletes `party`'s Closure on `date`, by the User, with an Edited Change
   * of its Party, of `closure` to `null`, as `addClosure` adds one.
   */
  removeClosure(party: PartyRef, date: string): Promise<RemoveClosureResult>;
  /**
   * Adds a Worked Holiday to `party` on `date`, an ISO date, by the User:
   * Remove on one of its Holidays, given its Observed date, or else its
   * date. Accepted on a date with no Holiday, where it does nothing. It
   * and an Edited Change of its Party, of `workedHoliday` from `null`,
   * commit together, a version on, the Party's row locked first, as
   * `addClosure` does. Refused on a date that's one of its Closures.
   */
  addWorkedHoliday(
    party: PartyRef,
    date: string,
  ): Promise<AddWorkedHolidayResult>;
  /**
   * Deletes `party`'s Worked Holiday on `date`, by the User, restoring its
   * Holiday, with an Edited Change of its Party, of `workedHoliday` to
   * `null`, as `addWorkedHoliday` adds one.
   */
  removeWorkedHoliday(
    party: PartyRef,
    date: string,
  ): Promise<RemoveWorkedHolidayResult>;
}

/**
 * A day write's changed list as it was before the write, whole: its
 * Party's Closures, or its Worked Holidays, by date.
 */
export type DaysBefore =
  { closures: Closure[] } | { workedHolidays: { date: string }[] };

/**
 * How a Party's day writes are announced: `announce` adds a written
 * Party's Event to the outbox in the write's transaction, given the
 * changed list's `before`, and says whether it did; `drain` publishes the
 * outbox once a write that announced commits.
 */
export interface DayAnnouncer {
  announce(
    trx: Transaction<DB>,
    party: PartyRef,
    before: DaysBefore,
  ): Promise<boolean>;
  drain(): Promise<void>;
}

/**
 * Parties' Holidays, Closures and Worked Holidays, written as `author`,
 * each day write announced by `announcer`.
 */
export function createPartyHolidaysData(
  db: Kysely<DB>,
  author: Author,
  announcer: DayAnnouncer,
): PartyHolidaysData {
  /** `party`'s Closures, in `db`. */
  const closuresOf = (db: Kysely<DB>, { party, id }: PartyRef) =>
    db
      .selectFrom("closures")
      .select(["date", "name"])
      .where(partyTables[party].column, "=", id);

  /** `party`'s Worked Holidays, in `db`. */
  const workedHolidaysOf = (db: Kysely<DB>, { party, id }: PartyRef) =>
    db
      .selectFrom("workedHolidays")
      .select("date")
      .where(partyTables[party].column, "=", id);

  /**
   * Runs `write` with `party`'s row locked until it commits, or refuses it
   * for an unknown Party or an Archived one. The lock serialises the
   * Party's day writes, so `write` can check a date isn't both a Closure
   * and a Worked Holiday. `write` gives its Change's `field`, `closure` or
   * `workedHoliday`, before and after, or its refusal; given them, it
   * bumps the Party's version, adds the Change and has `announcer` announce
   * the Party with the changed list's `before`, in the one transaction,
   * then drains the outbox once it commits, if it announced.
   */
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
    if (!ulid.test(party.id)) {
      return { ok: false, failure: "notFound" };
    }
    const { table, record } = partyTables[party.party];
    const { written, announced } = await db.transaction().execute(
      async (
        trx,
      ): Promise<{
        written: Written<Value, "notFound" | "archived" | Refusal>;
        announced: boolean;
      }> => {
        const refusing = (
          failure: "notFound" | "archived" | Refusal,
        ): {
          written: Written<Value, "notFound" | "archived" | Refusal>;
          announced: boolean;
        } => ({ written: { ok: false, failure }, announced: false });
        const current = await trx
          .selectFrom(table)
          .select(["version", "archived"])
          .where("id", "=", party.id)
          .forUpdate()
          .executeTakeFirst();
        if (!current) return refusing("notFound");
        if (current.archived) return refusing("archived");
        const listBefore: DaysBefore =
          field === "closure"
            ? {
                closures: await closuresOf(trx, party)
                  .orderBy("date")
                  .execute(),
              }
            : {
                workedHolidays: await workedHolidaysOf(trx, party)
                  .orderBy("date")
                  .execute(),
              };
        const written = await write(trx);
        if ("refused" in written) return refusing(written.refused);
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
        return {
          written: { ok: true, value: written.value },
          announced: await announcer.announce(trx, party, listBefore),
        };
      },
    );
    if (announced) await announcer.drain();
    return written;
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
