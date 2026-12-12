import { newId, SYSTEM, type Author } from "@poc/db";
import {
  holidaysDetailTypes,
  holidaysSource,
  type SyncFailureReason,
  type SyncFinishedDetail,
} from "@poc/events";
import { addToOutbox, drainOutbox, type Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { countries, type Country } from "@poc/ui/lib/countries";
import {
  sql,
  type Kysely,
  type Selectable,
  type Transaction,
  type Updateable,
} from "kysely";

import type { DB, Holidays } from "../../db/types.ts";
import { changeFields, record } from "../data/changes.server.ts";
import {
  announceCountryYear,
  type HolidaysOutboxEvent,
} from "../data/country-years.server.ts";
import { observedDate } from "../lib/dates.ts";
import {
  SourceError,
  type Source,
  type SourceCountry,
  type SourceHoliday,
} from "./source.ts";
import type {
  RunCounts,
  SyncFailure,
  SyncOutcome,
  SyncReason,
} from "./types.ts";

/**
 * Groupings of Regions the source names a Holiday's Regions by, which
 * aren't Regions: each stands for the Regions it groups.
 */
const groupings: Record<string, string[]> = {
  "GB-EAW": ["GB-ENG", "GB-WLS"],
  "GB-GBN": ["GB-ENG", "GB-SCT", "GB-WLS"],
  "GB-UKM": ["GB-ENG", "GB-NIR", "GB-SCT", "GB-WLS"],
};

/** The most Countries one `holidays` call asks for. */
const batchSize = 10;

/** How long to wait before each retry of a `429`: about 1 s, then 4 s. */
const retryDelays = [1000, 4000];

/** How long a run may go without an outcome before it's stopped responding. */
export const stuckAfter = "15 minutes";

export interface RunOptions {
  /** Where the Holidays come from. */
  source: Source;
  /**
   * Where the outbox is published once the run's outcome is committed: its
   * `Sync finished` and the Country-years it announced. A failure is
   * logged, and the Events wait in the outbox for the sweep. None leaves
   * them there.
   */
  publisher?: Publisher<HolidaysOutboxEvent>;
  /** Waits `ms` milliseconds, between retries. */
  sleep?: (ms: number) => Promise<void>;
}

export interface SyncOptions extends RunOptions {
  year: number;
  /** The Administrator who started it. */
  by: Author;
}

/**
 * Starts a Sync of `year` by `by`: marks a run stuck past 15 minutes
 * failed ("stopped responding"), then adds the running run. Resolves to the
 * new run's id, or `undefined` when another run is still going, as only
 * one may run at a time, across every year.
 */
export async function startSync(
  db: Kysely<DB>,
  { year, by }: { year: number; by: Author },
): Promise<string | undefined> {
  await db
    .updateTable("syncs")
    .set({
      outcome: "failed",
      reason: "stopped-responding",
      finishedAt: sql<Date>`now()`,
    })
    .where("outcome", "is", null)
    .where("startedAt", "<", sql<Date>`now() - ${stuckAfter}::interval`)
    .execute();

  const id = newId();
  try {
    await db
      .insertInto("syncs")
      .values({
        id,
        year,
        startedBy: { id: by.id, name: by.name, email: by.email },
        countriesTotal: countries.length,
      })
      .execute();
  } catch (error) {
    if (isRunningRefusal(error)) return undefined;
    throw error;
  }
  return id;
}

/** Whether `error` is the one-running-Sync index refusing a second. */
function isRunningRefusal(error: unknown) {
  return (
    error instanceof Error &&
    "constraint" in error &&
    error.constraint === "syncs_one_running_key"
  );
}

/**
 * Runs the started Sync with `id`: takes its year's Holidays for every
 * Country from `source`, merges them in one transaction per Country,
 * commits the run's outcome with its `Sync finished` in the outbox, then
 * publishes the outbox to `publisher`. Resolves to the Event's
 * `detail`.
 */
export async function runSync(
  db: Kysely<DB>,
  id: string,
  { source, publisher, sleep = wait }: RunOptions,
): Promise<SyncFinishedDetail> {
  const run = await db
    .selectFrom("syncs")
    .select(["year", "startedBy"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

  let reason: SyncReason | undefined;
  try {
    await syncCountries(db, id, run.year, source, sleep);
  } catch (error) {
    if (error instanceof Stopped) reason = error.reason;
    else {
      console.error(`Sync ${id} failed`, error);
      reason = "other";
    }
  }

  // The outcome and its `Sync finished` commit together (ADR 0044).
  const detail = await db.transaction().execute(async (trx) => {
    const finished = await trx
      .updateTable("syncs")
      .set({
        outcome: reason
          ? "failed"
          : sql<SyncOutcome>`case when countries_failed > 0 then 'finished-with-failures' else 'finished' end`,
        reason: reason ?? null,
        finishedAt: sql<Date>`now()`,
      })
      .where("id", "=", id)
      .returningAll()
      .executeTakeFirstOrThrow();

    const detail: SyncFinishedDetail = {
      id,
      by: run.startedBy,
      year: run.year,
      outcome: finished.outcome!,
      counts: {
        added: finished.added,
        updated: finished.updated,
        dropped: finished.dropped,
        kept: finished.kept,
      },
      countries: {
        done: finished.countriesDone,
        failed: finished.countriesFailed,
        total: finished.countriesTotal,
      },
      ...(reason && { reason: eventReason(reason) }),
    };
    await addToOutbox(trx, {
      source: holidaysSource,
      detailType: holidaysDetailTypes.syncFinished,
      detail,
    });
    return detail;
  });

  if (publisher) {
    try {
      await drainOutbox(db, publisher);
    } catch (error) {
      console.error(
        `Sync ${id}'s Events weren't all published; the sweep will publish the rest.`,
        error,
      );
    }
  }
  return detail;
}

/**
 * Starts a Sync of `year` and runs it to its end: `startSync`, then
 * `runSync`. Throws when another run is still going.
 */
export async function sync(
  db: Kysely<DB>,
  { year, by, ...options }: SyncOptions,
): Promise<SyncFinishedDetail> {
  const id = await startSync(db, { year, by });
  if (!id) throw new Error("A Sync is already running");
  return runSync(db, id, options);
}

/** A run's reason as the `Sync finished` Event gives it. */
function eventReason(reason: SyncReason): SyncFailureReason {
  return reason === "stopped-responding" ? "other" : reason;
}

function wait(ms: number) {
  return new Promise<void>((done) => setTimeout(done, ms));
}

/** The source stopped the run, for `reason`. */
class Stopped extends Error {
  readonly reason: SyncReason;

  constructor(reason: SyncReason) {
    super(`the source stopped the Sync: ${reason}`);
    this.reason = reason;
  }
}

/** A Holiday names a Region its Country's listing doesn't. */
class UnknownRegion extends Error {
  readonly region: string;

  constructor(region: string) {
    super(`unknown Region ${region}`);
    this.region = region;
  }
}

/**
 * Syncs every Country in batches, each asked for in one call, or one call
 * per Country when the batch's errs. Throws `Stopped` when the source
 * refuses our key, licence or quota.
 */
async function syncCountries(
  db: Kysely<DB>,
  id: string,
  year: number,
  source: Source,
  sleep: (ms: number) => Promise<void>,
) {
  const listings = await withRetries(() => source.countries(), sleep);
  const listed = new Map(
    listings.map((listing) => [listing.country.toUpperCase(), listing]),
  );

  /** Asks for `asked`'s Holidays, retrying `429`s. */
  const ask = (asked: Country[]) =>
    withRetries(() => source.holidays(asked, year), sleep);

  for (let start = 0; start < countries.length; start += batchSize) {
    const batch = countries.slice(start, start + batchSize);
    // A Country the source doesn't list has no Holidays and no Regions.
    const asked = batch.filter((country) => listed.has(country));
    const answers = new Map<Country, SourceHoliday[] | "failed">(
      batch.map((country) => [country, []]),
    );

    if (asked.length > 0) {
      try {
        for (const holiday of await ask(asked)) {
          const country = holiday.country.toUpperCase() as Country;
          const answer = answers.get(country);
          if (Array.isArray(answer) && asked.includes(country)) {
            answer.push(holiday);
          }
        }
      } catch (error) {
        if (error instanceof Stopped) throw error;
        // One call per Country, failing only those that still err.
        for (const country of asked) {
          if (asked.length === 1) {
            answers.set(country, "failed");
            continue;
          }
          try {
            answers.set(country, await ask([country]));
          } catch (error) {
            if (error instanceof Stopped) throw error;
            answers.set(country, "failed");
          }
        }
      }
    }

    for (const [country, answer] of answers) {
      if (answer === "failed") {
        await fail(db, id, { country, reason: "source" });
        continue;
      }
      try {
        await db.transaction().execute(async (trx) => {
          const counts = await mergeCountry(
            trx,
            country,
            year,
            listed.get(country),
            answer,
          );
          await progress(trx, id, counts);
          // Its first merge, or one that changed a Holiday.
          await announceCountryYear(trx, country, year, {
            unlessHeld: counts.added + counts.updated + counts.dropped === 0,
          });
        });
      } catch (error) {
        if (error instanceof UnknownRegion) {
          await fail(db, id, {
            country,
            reason: "unknown-region",
            region: error.region,
          });
        } else {
          console.error(`Sync ${id} couldn't save ${country}`, error);
          await fail(db, id, { country, reason: "save" });
        }
      }
    }
  }
}

/**
 * Calls `call`, retrying a `429` twice (about 1 s, then 4 s). Throws
 * `Stopped` for a `401`, a `402` or a third `429`, and any other error as
 * it is.
 */
async function withRetries<T>(
  call: () => Promise<T>,
  sleep: (ms: number) => Promise<void>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      if (error.status === 401) throw new Stopped("key-refused");
      if (error.status === 402) throw new Stopped("licence");
      if (error.status !== 429) throw error;
      if (attempt >= retryDelays.length) throw new Stopped("licence");
      await sleep(retryDelays[attempt]);
    }
  }
}

/** Records a Country done, adding what its merge did to the run's counts. */
async function progress(trx: Transaction<DB>, id: string, counts: RunCounts) {
  await trx
    .updateTable("syncs")
    .set((eb) => ({
      countriesDone: eb("countriesDone", "+", 1),
      added: eb("added", "+", counts.added),
      updated: eb("updated", "+", counts.updated),
      dropped: eb("dropped", "+", counts.dropped),
      kept: eb("kept", "+", counts.kept),
    }))
    .where("id", "=", id)
    .execute();
}

/** Records a Country done and failed, and why. */
async function fail(db: Kysely<DB>, id: string, failure: SyncFailure) {
  await db
    .updateTable("syncs")
    .set((eb) => ({
      countriesDone: eb("countriesDone", "+", 1),
      countriesFailed: eb("countriesFailed", "+", 1),
      failures: sql<string>`failures || ${JSON.stringify([failure])}::jsonb`,
    }))
    .where("id", "=", id)
    .execute();
}

/** A Holiday's shown values, as Sync compares and writes them. */
interface Values {
  name: string;
  date: string;
  observed: string | null;
  regions: string[];
}

const sameValues = (a: Values, b: Values) =>
  a.name === b.name &&
  a.date === b.date &&
  a.observed === b.observed &&
  a.regions.join() === b.regions.join();

/**
 * Merges `country`'s `year` with what the source lists, in `trx`: its
 * Regions, then its Holidays, each write with one Change by System.
 * Throws `UnknownRegion`, before writing anything, when a Holiday names a
 * Region the listing doesn't.
 */
async function mergeCountry(
  trx: Transaction<DB>,
  country: Country,
  year: number,
  listing: SourceCountry | undefined,
  listed: SourceHoliday[],
): Promise<RunCounts> {
  // Its Regions, without the groupings, which aren't Regions.
  const regions = new Map(
    (listing?.regions ?? [])
      .map(({ code, name }) => [code.toUpperCase(), name] as const)
      .filter(([code]) => !(code in groupings)),
  );

  // The source's Holidays as Sync writes them, one per uuid.
  const incoming = new Map<string, Values>();
  for (const holiday of listed) {
    if (incoming.has(holiday.uuid)) continue;
    const codes = new Set<string>();
    for (const code of holiday.regions.map((code) => code.toUpperCase())) {
      const expanded = groupings[code] ?? [code];
      for (const region of expanded) {
        if (!regions.has(region)) throw new UnknownRegion(code);
        codes.add(region);
      }
    }
    incoming.set(holiday.uuid, {
      name: holiday.name,
      date: holiday.date,
      observed: observedDate(holiday.date, holiday.observed),
      regions: [...codes].sort(),
    });
  }

  if (regions.size > 0) {
    await trx
      .insertInto("regions")
      .values([...regions].map(([code, name]) => ({ code, country, name })))
      .onConflict((oc) =>
        oc
          .column("code")
          .doUpdateSet((eb) => ({ name: eb.ref("excluded.name") }))
          .whereRef("regions.name", "<>", "excluded.name"),
      )
      .execute();
  }
  const names = await regionNamesOf(trx, country);

  const counts: RunCounts = { added: 0, updated: 0, dropped: 0, kept: 0 };
  const existing = await trx
    .selectFrom("holidays")
    .selectAll()
    .where("country", "=", country)
    .where("year", "=", year)
    .where("uuid", "is not", null)
    .execute();
  const known = new Map(existing.map((holiday) => [holiday.uuid!, holiday]));

  for (const [uuid, values] of incoming) {
    const synced = {
      syncedName: values.name,
      syncedDate: values.date,
      syncedObserved: values.observed,
      syncedRegions: values.regions,
      syncedListed: true,
    };
    const holiday = known.get(uuid);

    if (!holiday) {
      const added = await trx
        .insertInto("holidays")
        .values({
          id: newId(),
          country,
          year,
          uuid,
          ...values,
          ...synced,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      await addChange(trx, {
        record,
        kind: "added",
        by: SYSTEM,
        before: null,
        after: changeFields(added, names),
      });
      counts.added++;
      continue;
    }

    // The last-Synced values are always refreshed: never a Change.
    const changed = !sameValues(holiday, values) || holiday.dropped;
    if (holiday.corrected || !changed) {
      await trx
        .updateTable("holidays")
        .set(synced)
        .where("id", "=", holiday.id)
        .execute();
      if (holiday.corrected && !sameValues(holiday, values)) counts.kept++;
      continue;
    }

    // Follows the source, coming back if Dropped. A Remove stays.
    await write(trx, holiday, { ...values, ...synced, dropped: false }, names);
    counts.updated++;
  }

  for (const holiday of existing) {
    if (incoming.has(holiday.uuid!)) continue;
    if (holiday.corrected || holiday.dropped) {
      await trx
        .updateTable("holidays")
        .set({ syncedListed: false })
        .where("id", "=", holiday.id)
        .execute();
      if (holiday.corrected && !holiday.dropped) counts.kept++;
      continue;
    }
    await write(trx, holiday, { syncedListed: false, dropped: true }, names);
    counts.dropped++;
  }

  return counts;
}

/** Writes `set` to `holiday` by System, with its Change. */
async function write(
  trx: Transaction<DB>,
  holiday: Selectable<Holidays>,
  set: Updateable<Holidays>,
  names: ReadonlyMap<string, string>,
) {
  const after = await trx
    .updateTable("holidays")
    .set({
      ...set,
      version: holiday.version + 1,
      updatedAt: sql<Date>`now()`,
      updatedBy: SYSTEM,
    })
    .where("id", "=", holiday.id)
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record,
    kind: "edited",
    by: SYSTEM,
    before: changeFields(holiday, names),
    after: changeFields(after, names),
  });
}

/** The English names of `country`'s Regions, by code. */
async function regionNamesOf(trx: Transaction<DB>, country: Country) {
  const rows = await trx
    .selectFrom("regions")
    .select(["code", "name"])
    .where("country", "=", country)
    .execute();
  return new Map(rows.map(({ code, name }) => [code, name]));
}
