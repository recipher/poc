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
import { writeThenDrain, type Publisher } from "@poc/events/server";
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
import { isGone } from "../lib/is-gone.ts";
import { nationwide, sameRegions } from "../lib/regions.ts";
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
import {
  createWorkingWeeksData,
  type WorkingWeeksData,
} from "./working-weeks.server.ts";
import { updatedBy } from "./writes.server.ts";

export interface CountryListing {
  country: Country;
  name: string;
}

export interface Region {
  code: string;
  name: string;
}

export interface CountriesPage {
  countries: CountryListing[];
  page: number;
  pages: number;
  size: number;
  total: number;
}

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

interface HolidaysTaken {
  ok: true;
  holidays: Holiday[];
  total: number;
  page: number;
  pages: number;
  regions: Region[];
  yearsHeld: number[];
  reachesUnheld: boolean;
  viewable: boolean;
}

interface UnknownRegion {
  ok: false;
  regions: Region[];
}

export interface SyncedValues {
  name: string;
  date: string;
  observed: string | null;
  regions: string[];
  listed: boolean;
}

export type HolidayWithSynced = Holiday & { synced: SyncedValues | null };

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

export type Written = { ok: true; holiday: Holiday };

/**
 * Holidays' reads and writes, for a request's User. Loaders and actions
 * reach Holidays' data only through it, from the router context, never
 * through Kysely.
 */
export interface HolidaysData extends SyncsData, WorkingWeeksData {
  searchCountries(
    query: string,
    options?: { page?: number; size?: number },
  ): Promise<CountriesPage>;

  listYears(country: Country): Promise<number[]>;

  listRegions(country: Country): Promise<Region[]>;

  /** `region` may be `nationwide`, for only those the whole Country keeps. */
  listHolidays(
    country: Country,
    year: number,
    options?: { region?: string; removed?: boolean },
  ): Promise<Holiday[]>;

  /** Throws `FgaUnavailable` when FGA doesn't answer. */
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

  findHoliday(id: string | undefined): Promise<HolidayWithSynced | undefined>;

  addHoliday(
    country: Country,
    year: number,
    input: HolidayFields,
  ): Promise<Holiday>;

  editHoliday(id: string, input: HolidayFields): Promise<Written | EditRefused>;

  removeHoliday(
    id: string,
  ): Promise<Written | { ok: false; failure: "notFound" }>;

  restoreHoliday(
    id: string,
  ): Promise<
    | Written
    | { ok: false; failure: "notFound" }
    | { ok: false; failure: "dropped"; holiday: Holiday }
  >;

  listChanges(id: string, options?: { page?: number }): Promise<ChangesPage>;
}

export const holidaysDataContext = createContext<HolidaysData>();

const listed: CountryListing[] = countries
  .map((country) => ({ country, name: countryName(country) }))
  .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

function folded(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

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

const syncedColumns = [
  "syncedName",
  "syncedDate",
  "syncedObserved",
  "syncedRegions",
  "syncedListed",
] as const;

type WithSyncedColumns = Holiday &
  Pick<Selectable<Holidays>, (typeof syncedColumns)[number]>;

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

const added = (eb: ExpressionBuilder<DB, "holidays">) =>
  eb("uuid", "is", null).$castTo<boolean>().as("added");

const keptByAll = (eb: ExpressionBuilder<DB, "holidays">) =>
  eb("regions", "=", sql<string[]>`'{}'`);

const keptIn = (region: string) => (eb: ExpressionBuilder<DB, "holidays">) =>
  eb.or([keptByAll(eb), eb(sql.val(region), "=", eb.fn.any("regions"))]);

/**
 * Holidays' data, read and written as `user` on `db` (`holidays_app`).
 * Countries aren't a table: they're `@poc/ui`'s 249, named by `countryName`.
 * `launch` runs each Sync started; by default none runs, for tests.
 *
 * Each write adds exactly one Change to its Holiday's or Working week's
 * History, and its Country-year's snapshot or Working week's Event to the
 * outbox, in its own transaction (ADR 0018,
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

  const writing = <R>(write: (trx: Transaction<DB>) => Promise<R>) =>
    writeThenDrain(db, publisher, write);

  return {
    ...createSyncsData(db, author, launch),
    ...createWorkingWeeksData(db, author, publisher),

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
        size,
        total: matching.length,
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
        .$if(region !== undefined, (query) =>
          query.where(region === nationwide ? keptByAll : keptIn(region!)),
        )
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
      return writing(async (trx) => {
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
        return { ...shown, added: true };
      });
    },

    async editHoliday(id, fields) {
      return writing(async (trx) => {
        const current = await forUpdate(trx, id);
        if (!current) return { ok: false, failure: "notFound" } as const;
        if (isGone(current)) {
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
        return write(trx, current, { ...input, corrected: !current.added });
      });
    },

    async removeHoliday(id) {
      return writing(async (trx) => {
        const current = await forUpdate(trx, id);
        if (!current) return { ok: false, failure: "notFound" } as const;
        if (current.removed) {
          return { ok: true, holiday: shownOf(current) } as const;
        }
        return write(trx, current, { removed: true });
      });
    },

    async restoreHoliday(id) {
      return writing(async (trx) => {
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
          return write(trx, current, { removed: false });
        }
        // Handed back to Sync: what it last said, Dropped if it's gone.
        const said = await trx
          .selectFrom("holidays")
          .select(syncedColumns)
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        return write(trx, current, {
          removed: false,
          corrected: false,
          name: said.syncedName ?? current.name,
          date: said.syncedDate ?? current.date,
          observed: said.syncedObserved,
          regions: said.syncedRegions ?? [],
          dropped: said.syncedListed === false,
        });
      });
    },

    async listChanges(id, { page } = {}) {
      return readHistory(db, { record, id, page });
    },
  };

  /**
   * Writes `changes` to `current`, by the User, with the one Change it
   * makes, in `trx`, and announces its Country-year.
   * Remove and restore are Changes of kind `edited` too, so the Changes tab
   * shows the fields they change.
   */
  async function write(
    trx: Transaction<DB>,
    current: Stored,
    changes: Updateable<Holidays>,
  ): Promise<Written> {
    const holiday = await trx
      .updateTable("holidays")
      .set({
        ...changes,
        ...updatedBy(author),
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
