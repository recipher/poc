import {
  newId,
  offsetOf,
  pageSize,
  pagesOf,
  shownPage,
  type Author,
  authorOf,
} from "@poc/db";
import {
  addChange,
  readHistory,
  type ChangeKind,
  type ChangesPage,
} from "@poc/history";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import type { Asker } from "@poc/fga";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";
import {
  sql,
  type ExpressionBuilder,
  type Kysely,
  type Selectable,
  type Transaction,
  type Updateable,
} from "kysely";
import { createContext } from "react-router";

import type { DB, Holidays } from "../../db/types.ts";
import { sameRegions } from "../lib/regions.ts";
import { slug } from "../lib/slug.ts";
import { changeFields, record, regionNames } from "./changes.server.ts";
import {
  announceCountryYear,
  type HolidaysOutboxEvent,
} from "./country-years.server.ts";
import type { HolidayInput } from "./holiday-input.server.ts";
import {
  createSyncsData,
  type LaunchSync,
  type SyncsData,
} from "./syncs.server.ts";

/** A Country as the Countries column lists one. */
export interface CountryListing {
  country: Country;
  name: string;
}

/** A Region of a Country, as Sync last took it: its code and English name. */
export interface Region {
  /** Its ISO 3166-2 code, uppercase, such as `GB-SCT`. */
  code: string;
  name: string;
}

/** A page of the Countries matching a search, and how many pages they fill. */
export interface CountriesPage {
  countries: CountryListing[];
  /** The page shown: the one asked for, or the last if it's past the end. */
  page: number;
  pages: number;
}

/**
 * A Holiday as the pages show one: its shown values and markers, never
 * HolidayAPI's uuid or what the last Sync said. `added` is whether an
 * Administrator added it rather than Sync.
 */
export type Holiday = Pick<
  Selectable<Holidays>,
  | "id"
  | "country"
  | "year"
  | "name"
  | "date"
  | "observed"
  | "regions"
  | "corrected"
  | "removed"
  | "dropped"
> & { added: boolean };

/** A page of the Holidays taken between two dates, and how many there are. */
interface HolidaysTaken {
  ok: true;
  holidays: Holiday[];
  total: number;
  /** The page shown: the one asked for, or the last if it's past the end. */
  page: number;
  pages: number;
  /** The Country's Regions, to name a Holiday's by. */
  regions: Region[];
  /**
   * The years the Country has a Holiday in that is neither Removed nor
   * Dropped, oldest first: fewer than the year picker's, which lists a
   * year for those too.
   */
  yearsHeld: number[];
  /**
   * Whether the search reaches a year that isn't held: one from `from`'s
   * to `to`'s or, with no `to`, to the last year held, and the year after
   * it once nothing is found.
   */
  reachesUnheld: boolean;
  /** Whether the asker's User may view Holidays, and so open a Holiday's page. */
  viewable: boolean;
}

/** A Region asked for that isn't one of its Country's, which are `regions`. */
interface UnknownRegion {
  ok: false;
  regions: Region[];
}

/**
 * What the last Sync said of a Synced Holiday: HolidayAPI's values, which
 * restoring it puts back, and whether HolidayAPI still lists it.
 */
export interface SyncedValues {
  name: string;
  date: string;
  observed: string | null;
  regions: string[];
  listed: boolean;
}

/**
 * A Holiday as its own page shows it: with what the last Sync said, or
 * `null` for an Added one, which Sync never touches.
 */
export type HolidayWithSynced = Holiday & { synced: SyncedValues | null };

/**
 * Why an edit wasn't saved: there's no Holiday with that id, or it's
 * read-only now, Removed by an Administrator or Dropped by Sync. `holiday`
 * is the Holiday as it is.
 */
export type EditRefused =
  | { ok: false; failure: "notFound" }
  | { ok: false; failure: "removed" | "dropped"; holiday: Holiday };

/**
 * A Holiday's fields as an Administrator gives them: no `regions` is
 * nationwide for a Holiday added, and its Regions as they are for one
 * edited.
 */
export type HolidayFields = Omit<HolidayInput, "regions"> & {
  regions?: string[];
};

/** What a write left: the Holiday as it is now. */
export type Written = { ok: true; holiday: Holiday };

/**
 * Holidays' reads and writes, for a request's User. Loaders and actions
 * reach Holidays' data only through it, from the router context, never
 * through Kysely.
 */
export interface HolidaysData extends SyncsData {
  /**
   * Page `page`, `size` to a page, of the Countries whose English name
   * contains `query` (ignoring case and accents) or whose alpha-2 code is
   * `query` (ignoring case), by name, a Country whose code it is first.
   * Every Country for a blank query.
   */
  searchCountries(
    query: string,
    options?: { page?: number; size?: number },
  ): Promise<CountriesPage>;

  /** The years `country` has any Holidays in, oldest first. */
  listYears(country: Country): Promise<number[]>;

  /**
   * The Regions Sync knows `country` has, by name: none for a Country that
   * has none or has never been Synced.
   */
  listRegions(country: Country): Promise<Region[]>;

  /**
   * `country`'s Holidays in `year`, in date order, then by name: neither
   * Removed nor Dropped ones, unless `removed`, which lists them too. Given
   * a `region` (its uppercase code), only the nationwide ones and that
   * Region's own.
   */
  listHolidays(
    country: Country,
    year: number,
    options?: { region?: string; removed?: boolean },
  ): Promise<Holiday[]>;

  /**
   * Page `page`, `size` to a page, of `country`'s Holidays taken from
   * `from` to `to` (dates; with no `to`, from `from` on), in any year:
   * neither Removed nor Dropped ones, in the order they're taken, then by
   * name. A Holiday is taken on its Observed date where it has one. Given a
   * `region` (its uppercase code), only the nationwide ones and that
   * Region's own; a `region` that isn't one of the Country's finds nothing
   * and gives the Country's Regions instead.
   *
   * For `asker`'s User, whoever they are: it reads no more than the list
   * shows, and says whether they hold `can_view` on Holidays, the App
   * gate's check. Throws `FgaUnavailable` when FGA doesn't answer.
   */
  findHolidaysTakenAs(
    asker: Asker,
    country: Country,
    options: {
      from: string;
      to?: string;
      region?: string;
      page?: number;
      size?: number;
    },
  ): Promise<HolidaysTaken | UnknownRegion>;

  /**
   * The Holiday with `id`, whatever its markers, with what the last Sync
   * said of it, if there is one.
   */
  findHoliday(id: string | undefined): Promise<HolidayWithSynced | undefined>;

  /**
   * Adds a Holiday to `country`'s `year`, by the User, with
   * its first Change, which holds every field.
   */
  addHoliday(
    country: Country,
    year: number,
    input: HolidayFields,
  ): Promise<Holiday>;

  /**
   * Edits the Holiday with `id` to `input`, by the User. A Synced one
   * becomes Corrected. A Removed or Dropped one is read-only, so the edit
   * is refused. An edit that changes nothing writes nothing and leaves no
   * Change.
   */
  editHoliday(id: string, input: HolidayFields): Promise<Written | EditRefused>;

  /**
   * Removes the Holiday with `id`, by the User: it leaves the year's list
   * but keeps its page. One already Removed is left as it is.
   */
  removeHoliday(
    id: string,
  ): Promise<Written | { ok: false; failure: "notFound" }>;

  /**
   * Restores the Holiday with `id`, by the User, as one Change. An Added
   * one only has its Remove lifted. A Synced one is handed back to Sync:
   * its Remove and Corrected are cleared and the last-Synced values put
   * back, and if HolidayAPI no longer lists it, it's Dropped. One with
   * nothing to restore (neither Removed nor Corrected) is left as it is. A
   * Dropped one is read-only, so the restore is refused.
   */
  restoreHoliday(
    id: string,
  ): Promise<
    | Written
    | { ok: false; failure: "notFound" }
    | { ok: false; failure: "dropped"; holiday: Holiday }
  >;

  /** Page `page` of the Holiday with `id`'s History, newest first. */
  listChanges(id: string, options?: { page?: number }): Promise<ChangesPage>;
}

/** The request's Holidays data, which the root middleware sets. */
export const holidaysDataContext = createContext<HolidaysData>();

/** Every Country, by its English name. */
const listed: CountryListing[] = countries
  .map((country) => ({ country, name: countryName(country) }))
  .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

/** `text` in lower case without accents, so "aland" finds "Åland Islands". */
function folded(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** A Holiday's columns as the pages show them. */
const columns = [
  "id",
  "country",
  "year",
  "name",
  "date",
  "observed",
  "regions",
  "corrected",
  "removed",
  "dropped",
] as const;

/** What the last Sync said of a Holiday: none of it for an Added one. */
const syncedColumns = [
  "syncedName",
  "syncedDate",
  "syncedObserved",
  "syncedRegions",
  "syncedListed",
] as const;

/** A Holiday as read with `syncedColumns`. */
type WithSyncedColumns = Holiday &
  Pick<Selectable<Holidays>, (typeof syncedColumns)[number]>;

/** `row`'s Holiday, with what the last Sync said of it, if anything. */
function withSynced({
  syncedName,
  syncedDate,
  syncedObserved,
  syncedRegions,
  syncedListed,
  ...holiday
}: WithSyncedColumns): HolidayWithSynced {
  const synced =
    holiday.added || syncedName === null || syncedDate === null
      ? null
      : {
          name: syncedName,
          date: syncedDate,
          observed: syncedObserved,
          regions: syncedRegions ?? [],
          listed: syncedListed ?? false,
        };
  return { ...holiday, synced };
}

/** Whether a Holiday is Added: it has no HolidayAPI uuid. */
const added = (eb: ExpressionBuilder<DB, "holidays">) =>
  eb("uuid", "is", null).$castTo<boolean>().as("added");

/** Whether a Holiday is kept in `region`: it's nationwide, or the Region's own. */
const keptIn = (region: string) => (eb: ExpressionBuilder<DB, "holidays">) =>
  eb.or([
    eb("regions", "=", sql<string[]>`'{}'`),
    eb(sql.val(region), "=", eb.fn.any("regions")),
  ]);

/**
 * Holidays' data, read and written as `user` on `db` (`holidays_app`).
 * Countries aren't a table: they're `@poc/ui`'s 249, named by `countryName`.
 * `launch` runs each Sync started; by default none runs, for tests.
 *
 * Each write adds exactly one Change to the Holiday's History, and its
 * Country-year's snapshot to the outbox, in its own transaction (ADR 0018,
 * ADR 0055). Once it commits, the outbox is drained to `publisher`; with
 * none, for tests, its Events stay there.
 */
export function createHolidaysData(
  db: Kysely<DB>,
  user: Author,
  {
    launch = () => {},
    publisher,
  }: { launch?: LaunchSync; publisher?: Publisher<HolidaysOutboxEvent> } = {},
): HolidaysData {
  const author = authorOf(user);

  /**
   * Runs `run` in one transaction, then, if it wrote (calling `wrote`),
   * drains the outbox, which never throws.
   */
  async function writing<R>(
    run: (trx: Transaction<DB>, wrote: () => void) => Promise<R>,
  ): Promise<R> {
    let written = false;
    const result = await db.transaction().execute((trx) =>
      run(trx, () => {
        written = true;
      }),
    );
    if (written && publisher) await drainAfterWrite(db, publisher);
    return result;
  }

  return {
    ...createSyncsData(db, author, launch),

    async searchCountries(query, { page = 1, size = pageSize } = {}) {
      const q = folded(query.trim());
      const matching = q
        ? [
            ...listed.filter(({ country }) => country.toLowerCase() === q),
            ...listed.filter(
              ({ country, name }) =>
                country.toLowerCase() !== q && folded(name).includes(q),
            ),
          ]
        : listed;
      const pages = pagesOf(matching.length, size);
      const shown = shownPage(page, pages);
      const offset = offsetOf(shown, size);
      return {
        countries: matching.slice(offset, offset + size),
        page: shown,
        pages,
      };
    },

    async listYears(country) {
      const rows = await db
        .selectFrom("holidays")
        .select("year")
        .distinct()
        .where("country", "=", country)
        .orderBy("year")
        .execute();
      return rows.map(({ year }) => year);
    },

    async listRegions(country) {
      return db
        .selectFrom("regions")
        .select(["code", "name"])
        .where("country", "=", country)
        .orderBy("name")
        .orderBy("code")
        .execute();
    },

    async listHolidays(country, year, { region, removed = false } = {}) {
      return db
        .selectFrom("holidays")
        .select(columns)
        .select(added)
        .where("country", "=", country)
        .where("year", "=", year)
        .$if(region !== undefined, (query) => query.where(keptIn(region!)))
        .$if(!removed, (query) =>
          query.where("removed", "=", false).where("dropped", "=", false),
        )
        .orderBy("date")
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    async findHolidaysTakenAs(
      asker,
      country,
      { from, to, region, page = 1, size = pageSize },
    ) {
      const regions = await this.listRegions(country);
      if (
        region !== undefined &&
        !regions.some(({ code }) => code === region)
      ) {
        return { ok: false, regions };
      }
      const taken = sql<string>`coalesce(observed, date)`;
      const inUse = db
        .selectFrom("holidays")
        .where("country", "=", country)
        .where("removed", "=", false)
        .where("dropped", "=", false);
      const matching = inUse
        .where(taken, ">=", from)
        .$if(to !== undefined, (query) => query.where(taken, "<=", to!))
        .$if(region !== undefined, (query) => query.where(keptIn(region!)));
      const [{ total }, held, viewable] = await Promise.all([
        matching
          .select((eb) => eb.fn.countAll<number>().as("total"))
          .executeTakeFirstOrThrow(),
        inUse.select("year").distinct().orderBy("year").execute(),
        asker.check(`app:${slug}`, "can_view"),
      ]);
      const pages = pagesOf(Number(total), size);
      const shown = shownPage(page, pages);
      const holidays = await matching
        .select(columns)
        .select(added)
        .orderBy(taken)
        .orderBy("name")
        .orderBy("id")
        .limit(size)
        .offset(offsetOf(shown, size))
        .execute();
      const yearsHeld = held.map(({ year }) => year);
      const first = Number(from.slice(0, 4));
      const last = to
        ? Number(to.slice(0, 4))
        : Math.max(first, yearsHeld.at(-1) ?? first) +
          (Number(total) === 0 ? 1 : 0);
      const reachesUnheld = Array.from(
        { length: last - first + 1 },
        (_, i) => first + i,
      ).some((year) => !yearsHeld.includes(year));
      return {
        ok: true,
        holidays,
        total: Number(total),
        page: shown,
        pages,
        regions,
        yearsHeld,
        reachesUnheld,
        viewable,
      };
    },

    async findHoliday(id) {
      if (id === undefined) return undefined;
      const found = await db
        .selectFrom("holidays")
        .select(columns)
        .select(added)
        .select(syncedColumns)
        .where("id", "=", id)
        .executeTakeFirst();
      return found && withSynced(found);
    },

    async addHoliday(country, year, input) {
      return writing(async (trx, wrote) => {
        const holiday = await trx
          .insertInto("holidays")
          .values({
            id: newId(),
            country,
            year,
            ...input,
            createdBy: author,
            updatedBy: author,
          })
          .returning([...columns, "version"])
          .executeTakeFirstOrThrow();
        const { version, ...shown } = holiday;
        await addChange(trx, {
          record,
          kind: "added" satisfies ChangeKind,
          by: author,
          before: null,
          after: changeFields(
            { ...shown, version },
            await regionNames(trx, shown.regions),
          ),
        });
        await announceCountryYear(trx, country, year);
        wrote();
        return { ...shown, added: true };
      });
    },

    async editHoliday(id, fields) {
      return writing(async (trx, wrote) => {
        const current = await forUpdate(trx, id);
        if (!current) return { ok: false, failure: "notFound" } as const;
        if (current.removed || current.dropped) {
          const failure = current.removed ? "removed" : "dropped";
          return { ok: false, failure, holiday: shownOf(current) } as const;
        }
        const input = { ...fields, regions: fields.regions ?? current.regions };
        if (
          current.name === input.name &&
          current.date === input.date &&
          current.observed === input.observed &&
          sameRegions(current.regions, input.regions)
        ) {
          return { ok: true, holiday: shownOf(current) } as const;
        }
        // Sync leaves an edited Synced Holiday alone from now on.
        return write(
          trx,
          current,
          { ...input, corrected: !current.added },
          wrote,
        );
      });
    },

    async removeHoliday(id) {
      return writing(async (trx, wrote) => {
        const current = await forUpdate(trx, id);
        if (!current) return { ok: false, failure: "notFound" } as const;
        if (current.removed) {
          return { ok: true, holiday: shownOf(current) } as const;
        }
        return write(trx, current, { removed: true }, wrote);
      });
    },

    async restoreHoliday(id) {
      return writing(async (trx, wrote) => {
        const current = await forUpdate(trx, id);
        if (!current) return { ok: false, failure: "notFound" } as const;
        if (current.dropped) {
          return {
            ok: false,
            failure: "dropped",
            holiday: shownOf(current),
          } as const;
        }
        if (!current.removed && !current.corrected) {
          return { ok: true, holiday: shownOf(current) } as const;
        }
        if (current.added) {
          return write(trx, current, { removed: false }, wrote);
        }
        // Handed back to Sync: what it last said, Dropped if it's gone.
        const said = await trx
          .selectFrom("holidays")
          .select(syncedColumns)
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        return write(
          trx,
          current,
          {
            removed: false,
            corrected: false,
            name: said.syncedName ?? current.name,
            date: said.syncedDate ?? current.date,
            observed: said.syncedObserved,
            regions: said.syncedRegions ?? [],
            dropped: said.syncedListed === false,
          },
          wrote,
        );
      });
    },

    async listChanges(id, { page } = {}) {
      return readHistory(db, { record, id, page });
    },
  };

  /**
   * Writes `changes` to `current`, by the User, with the one Change it
   * makes, in `trx`, and announces its Country-year, telling `wrote`.
   * Remove and restore are Changes of kind `edited` too, so the Changes tab
   * shows the fields they change.
   */
  async function write(
    trx: Transaction<DB>,
    current: Stored,
    changes: Updateable<Holidays>,
    wrote: () => void,
  ): Promise<Written> {
    const holiday = await trx
      .updateTable("holidays")
      .set({
        ...changes,
        updatedAt: sql<Date>`now()`,
        updatedBy: author,
        version: sql<number>`version + 1`,
      })
      .where("id", "=", current.id)
      .returning([...columns, "version"])
      .returning(added)
      .executeTakeFirstOrThrow();
    const names = await regionNames(trx, [
      ...current.regions,
      ...holiday.regions,
    ]);
    await addChange(trx, {
      record,
      kind: "edited" satisfies ChangeKind,
      by: author,
      before: changeFields(current, names),
      after: changeFields(holiday, names),
    });
    await announceCountryYear(trx, current.country, current.year);
    wrote();
    return { ok: true, holiday: shownOf(holiday) };
  }
}

/** A Holiday as a write reads it: as the pages show it, and its `version`. */
type Stored = Holiday & { version: number };

/** The Holiday with `id`, locked for the rest of `trx`, if there is one. */
function forUpdate(
  trx: Transaction<DB>,
  id: string,
): Promise<Stored | undefined> {
  return trx
    .selectFrom("holidays")
    .select([...columns, "version"])
    .select(added)
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
}

/** `stored` as the pages show it, without its `version`. */
function shownOf(stored: Stored): Holiday {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out
  const { version, ...holiday } = stored;
  return holiday;
}
