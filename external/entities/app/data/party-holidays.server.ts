// A Party's Holidays tab (ADR 0063): its Country's Holidays, and its
// Region's, as Entities' Copy holds them, beside its own Closures. Kept
// for any Party with days of its own that Entities keeps, by `PartyRef`:
// each is a Change in its Party's History.
import { newId, type Author, type Result } from "@poc/db";
import { addChange } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { ulid } from "../lib/ulid.ts";
import { updatedBy } from "./writes.server.ts";

/**
 * Where each kind of Party with Closures is kept: its table, its record
 * kind in the History, and the column of `closures` naming it.
 */
const partyTables = {
  legalEntity: {
    table: "legalEntities",
    record: "legal-entity",
    column: "legalEntityId",
  },
} as const;

/** The column of `closures` naming a Closure's Party. */
type PartyColumn = (typeof partyTables)[keyof typeof partyTables]["column"];

/** A Closure's write's outcome, as `Result` gives it for `Failure`. */
type ClosureWritten<Failure extends string> =
  { ok: true; value: Closure } | { ok: false; failure: Failure };

/** A kind of Party that has Closures of its own in Entities. */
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
 * date, Observed date if it has one, and Region (`null` for one the whole
 * Country keeps), or one of its Closures.
 */
export type PartyDay =
  | {
      kind: "holiday";
      name: string;
      date: string;
      observed: string | null;
      region: string | null;
    }
  | ({ kind: "closure" } & Closure);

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
   * those it has Closures in.
   */
  years: number[];
}

/**
 * What adding a Closure did: listed it, or refused it for an unknown Party
 * (`notFound`), an Archived one (`archived`), or a date that already is
 * one of its Closures (`alreadyClosed`).
 */
export type AddClosureResult = Result<
  Closure,
  "notFound" | "archived" | "alreadyClosed"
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

/** What Entities' loaders read and its actions write of Parties' days. */
export interface PartyHolidaysData {
  /**
   * `party`'s Holidays and Closures in `year`: its Country's Holidays for
   * the whole Country and, if it has one, its Region, as the Copy holds
   * them (only those that count: none Removed or Dropped), and its
   * Closures, whether or not the Copy holds the year. `undefined` for an
   * unknown or malformed id.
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
   * one date at once, the second is refused. Refused too for an Archived
   * Party, which is read-only.
   */
  addClosure(party: PartyRef, closure: Closure): Promise<AddClosureResult>;
  /**
   * Deletes `party`'s Closure on `date`, by the User, with an Edited Change
   * of its Party, of `closure` to `null`, as `addClosure` adds one.
   */
  removeClosure(party: PartyRef, date: string): Promise<RemoveClosureResult>;
}

/** Parties' Holidays and Closures, written as `author`. */
export function createPartyHolidaysData(
  db: Kysely<DB>,
  author: Author,
): PartyHolidaysData {
  /** `party`'s Closures, in `db`. */
  const closuresOf = (db: Kysely<DB>, { party, id }: PartyRef) =>
    db
      .selectFrom("closures")
      .select(["date", "name"])
      .where(partyTables[party].column, "=", id);

  /**
   * Runs `write` with `party`'s row locked until it commits, or refuses it
   * for an unknown Party or an Archived one. `write` gives the Change's
   * `closure` before and after, or its refusal; given them, it bumps the
   * Party's version and adds the Change, in the one transaction.
   */
  function writingClosure<Refusal extends string>(
    party: PartyRef,
    write: (
      trx: Transaction<DB>,
    ) => Promise<
      | { before: Closure | null; after: Closure | null; value: Closure }
      | { refused: Refusal }
    >,
  ): Promise<ClosureWritten<"notFound" | "archived" | Refusal>> {
    if (!ulid.test(party.id)) {
      return Promise.resolve({ ok: false, failure: "notFound" });
    }
    const { table, record } = partyTables[party.party];
    return db
      .transaction()
      .execute(
        async (
          trx,
        ): Promise<ClosureWritten<"notFound" | "archived" | Refusal>> => {
          const current = await trx
            .selectFrom(table)
            .select(["version", "archived"])
            .where("id", "=", party.id)
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { ok: false, failure: "notFound" };
          if (current.archived) return { ok: false, failure: "archived" };
          const written = await write(trx);
          if ("refused" in written)
            return { ok: false, failure: written.refused };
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
              closure: written.before,
            },
            after: {
              id: party.id,
              version: row.version,
              closure: written.after,
            },
          });
          return { ok: true, value: written.value };
        },
      );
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
      const [countryYear, closures, heldYears, closureYears] =
        await Promise.all([
          db
            .selectFrom("holidayCountryYears")
            .select("holidays")
            .where("country", "=", country)
            .where("year", "=", year)
            .executeTakeFirst(),
          closuresOf(db, party)
            .where("date", ">=", `${year}-01-01`)
            .where("date", "<=", `${year}-12-31`)
            .execute(),
          db
            .selectFrom("holidayCountryYears")
            .select("year")
            .where("country", "=", country)
            .execute(),
          closuresOf(db, party)
            .clearSelect()
            .select(sql<number>`extract(year from date)::int`.as("year"))
            .distinct()
            .execute(),
        ]);
      const days: PartyDay[] = [
        ...(countryYear?.holidays ?? [])
          .filter(
            ({ regions }) =>
              regions.length === 0 ||
              (region !== null && regions.includes(region)),
          )
          .map(({ name, date, observed, regions }): PartyDay => ({
            kind: "holiday",
            name,
            date,
            observed: observed ?? null,
            region: regions.length === 0 ? null : region,
          })),
        ...closures.map((closure): PartyDay => ({
          kind: "closure",
          ...closure,
        })),
      ];
      return {
        country,
        region,
        year,
        held: countryYear !== undefined,
        // Stable, so a date's Holidays stay before its Closure.
        days: days.sort((a, b) => a.date.localeCompare(b.date)),
        years: [
          ...new Set([...heldYears, ...closureYears].map(({ year }) => year)),
        ].sort((a, b) => a - b),
      };
    },

    addClosure(party, { date, name }) {
      const closure = { date, name: name?.trim() || null };
      return writingClosure<"alreadyClosed">(party, async (trx) => {
        const existing = await closuresOf(trx, party)
          .where("date", "=", date)
          .executeTakeFirst();
        if (existing) return { refused: "alreadyClosed" };
        await trx
          .insertInto("closures")
          .values({
            id: newId(),
            ...({ [partyTables[party.party].column]: party.id } as Partial<
              Record<PartyColumn, string>
            >),
            ...closure,
            createdBy: author,
          })
          .execute();
        return { before: null, after: closure, value: closure };
      });
    },

    removeClosure(party, date) {
      return writingClosure<"notClosed">(party, async (trx) => {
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
  };
}
