import type { Author } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { startSync, stuckAfter } from "../sync/sync.server.ts";
import type { SyncFailure, SyncOutcome, SyncReason } from "../sync/types.ts";

/** A Sync run, as the Sync page shows one. */
export interface SyncRun {
  id: string;
  year: number;
  /** The Administrator who started it. */
  startedBy: Author;
  startedAt: Date;
  /** None while it runs. */
  finishedAt: Date | null;
  /** None while it runs. */
  outcome: SyncOutcome | null;
  /** Why it failed, only when it did. */
  reason: SyncReason | null;
  added: number;
  updated: number;
  dropped: number;
  kept: number;
  /** The Countries done, failed ones included. */
  countriesDone: number;
  countriesFailed: number;
  countriesTotal: number;
  /** The failed Countries, in the order they failed. */
  failures: SyncFailure[];
}

/** A year's latest Sync run, and when the year was last Synced. */
export interface SyncedYear {
  year: number;
  latest: SyncRun;
  /**
   * When its latest run that finished, with or without failed Countries,
   * finished: none if no run of it has.
   */
  lastSynced: Date | null;
}

/** What the Sync page shows. */
export interface SyncPage {
  /** Every year with a Sync run or any Holidays, oldest first. */
  years: number[];
  /**
   * The run going now, if any, and whether it's stuck: it started more than
   * 15 minutes ago, so starting another marks it failed.
   */
  running: (SyncRun & { stuck: boolean }) | undefined;
  /** Each year's latest run, the newest year first. */
  synced: SyncedYear[];
}

/** Why HolidayAPI stopped a run: it refused our licence (or quota), or key. */
export type StoppedReason = Extract<SyncReason, "licence" | "key-refused">;

/** The licence error: the run HolidayAPI stopped, which Holidays shows. */
export interface LicenceError {
  year: number;
  reason: StoppedReason;
  /** The Administrator who started it. */
  startedBy: Author;
  startedAt: Date;
}

export interface SyncsData {
  /** The Sync page's view: the years offered, the running run, each year's latest. */
  syncPage(): Promise<SyncPage>;

  /**
   * The licence error: the latest run HolidayAPI stopped, of any year, while
   * no run has finished since, with or without failed Countries. None
   * otherwise: a running Sync, or one that failed for another reason,
   * doesn't clear it.
   */
  licenceError(): Promise<LicenceError | undefined>;

  /**
   * When `year` was last Synced: when its latest run that finished, with or
   * without failed Countries, finished. None if none has.
   */
  lastSynced(year: number): Promise<Date | undefined>;

  /**
   * Starts a Sync of `year` by the User, marking a run stuck past 15
   * minutes failed first, and launches it. Resolves to the run's id, or
   * `undefined` when another run is still going.
   */
  startSync(year: number): Promise<string | undefined>;
}

/**
 * Launches the started Sync run with `id`, without waiting for it to run:
 * in Isolation in the server process, otherwise in Sync's Lambda, which it
 * resolves once it has invoked.
 */
export type LaunchSync = (id: string) => void | Promise<void>;

const runColumns = [
  "id",
  "year",
  "startedBy",
  "startedAt",
  "finishedAt",
  "outcome",
  "reason",
  "added",
  "updated",
  "dropped",
  "kept",
  "countriesDone",
  "countriesFailed",
  "countriesTotal",
  "failures",
] as const;

/** The finished outcomes: a run that finished, with or without failures. */
const finished: SyncOutcome[] = ["finished", "finished-with-failures"];

/** Why HolidayAPI stops a run, as opposed to a failed Country. */
const stoppedReasons: StoppedReason[] = ["licence", "key-refused"];

/**
 * The Sync page's reads and starting a Sync, as `author` on `db`. `launch`
 * runs each run started.
 */
export function createSyncsData(
  db: Kysely<DB>,
  author: Author,
  launch: LaunchSync,
): SyncsData {
  return {
    async syncPage() {
      const [latest, lastSynced, years, running] = await Promise.all([
        db
          .selectFrom("syncs")
          .select(runColumns)
          .distinctOn("year")
          .orderBy("year", "desc")
          .orderBy("startedAt", "desc")
          .execute(),
        db
          .selectFrom("syncs")
          .select(["year", (eb) => eb.fn.max("finishedAt").as("at")])
          .where("outcome", "in", finished)
          .groupBy("year")
          .execute(),
        db
          .selectFrom("holidays")
          .select("year")
          .union(db.selectFrom("syncs").select("year"))
          .orderBy("year")
          .execute(),
        db
          .selectFrom("syncs")
          .select(runColumns)
          .select(
            sql<boolean>`started_at < now() - ${stuckAfter}::interval`.as(
              "stuck",
            ),
          )
          .where("outcome", "is", null)
          .executeTakeFirst(),
      ]);
      const synced = new Map(lastSynced.map(({ year, at }) => [year, at]));
      return {
        years: years.map(({ year }) => year),
        running,
        synced: latest.map((run) => ({
          year: run.year,
          latest: run,
          lastSynced: synced.get(run.year) ?? null,
        })),
      };
    },

    async licenceError() {
      const stopped = await db
        .selectFrom("syncs as stopped")
        .select(["year", "reason", "startedBy", "startedAt"])
        .where("outcome", "=", "failed")
        .where("reason", "in", stoppedReasons)
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom("syncs as later")
                .select("later.id")
                .where("later.outcome", "in", finished)
                .whereRef("later.finishedAt", ">", "stopped.finishedAt"),
            ),
          ),
        )
        .orderBy("finishedAt", "desc")
        .limit(1)
        .executeTakeFirst();
      return stopped && { ...stopped, reason: stopped.reason as StoppedReason };
    },

    async lastSynced(year) {
      const { at } = await db
        .selectFrom("syncs")
        .select((eb) => eb.fn.max("finishedAt").as("at"))
        .where("year", "=", year)
        .where("outcome", "in", finished)
        .executeTakeFirstOrThrow();
      return at ?? undefined;
    },

    async startSync(year) {
      const id = await startSync(db, { year, by: author });
      if (id) await launch(id);
      return id;
    },
  };
}
