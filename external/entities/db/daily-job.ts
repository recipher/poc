// `EntitiesDailyJob`'s Lambda handler, as `entities_app`, at ten past
// midnight UTC every day (`infra/daily-job.ts`), once the day has begun in
// the UK too: ends the Payroll provider memberships whose day has come and
// announces those ending within 14 days (ADR 0110), announces the Overseas
// bases due for review (ADR 0118), then drains the tuple outbox to FGA and
// the outbox to the platform's Bus. While Entities, or
// the suite, is under Maintenance (ADR 0048), it skips its run, and the
// next day's makes it up.
import { writerPaused } from "@poc/auth/maintenance";
import { createDb, type Connection } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import { drainOutbox, type Publisher } from "@poc/events/server";
import { drainTupleOutbox, type TupleWriter } from "@poc/fga/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import { entitiesTuples } from "../app/data/entities-tuples.server.ts";
import { announceOverseasBasisReviews } from "../app/data/overseas-basis.server.ts";
import {
  announceMembershipsEnding,
  endPayrollProviderMemberships,
} from "../app/data/payroll-provider-members.server.ts";
import { entitiesWriter } from "../app/lib/fga-writer.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import { todayInUk } from "../app/lib/uk-days.ts";
import type { DB } from "./types.ts";

export interface DailyJobOptions {
  /** Entities' `EntitiesDatabase` link, read on each run. */
  connection: () => Connection;
  publisher: Publisher<EntitiesEvent>;
  writer: TupleWriter;
  /** Whether Entities' writers are paused: `writerPaused("entities")`. */
  paused: () => Promise<boolean>;
  /** The clock. */
  now?: () => Date;
}

/** What a step of the run is given. */
interface Run extends Pick<DailyJobOptions, "publisher" | "writer"> {
  db: Kysely<DB>;
  /** The day it is in the UK. */
  today: string;
}

/**
 * What a run does, in order, each saying what it did for the log. Each must
 * be safe to run again, and make up a day that was missed.
 */
const steps: ((run: Run) => Promise<string>)[] = [
  async ({ db, publisher, writer, today }) =>
    `ended ${await endPayrollProviderMemberships(db, { publisher, writer }, today)} Payroll provider memberships`,
  async ({ db, today }) =>
    `announced memberships ending at ${await announceMembershipsEnding(db, today)} Payroll providers`,
  async ({ db, today }) =>
    `announced ${await announceOverseasBasisReviews(db, today)} Overseas bases due for review`,
];

/**
 * The job's run: unless paused, takes each step, whether or not another
 * failed, then drains the tuple outbox and the outbox, then throws the first
 * failure, so that the run shows as failed. What a drain leaves is
 * `EntitiesOutboxSweep`'s.
 */
export function dailyJob({
  connection,
  publisher,
  writer,
  paused,
  now = () => new Date(),
}: DailyJobOptions): () => Promise<void> {
  return async () => {
    if (await paused()) {
      console.log("Skipped the daily job: Entities is under Maintenance.");
      return;
    }
    // A paused cluster takes about 15 s to resume.
    const db = createDb<DB>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    const failures: unknown[] = [];
    const attempt = async (step: () => Promise<void>) => {
      try {
        await step();
      } catch (error) {
        console.error(error);
        failures.push(error);
      }
    };
    try {
      const today = todayInUk(now());
      for (const step of steps) {
        await attempt(async () => {
          const did = await step({ db, publisher, writer, today });
          console.log(`On ${today}, ${did}.`);
        });
      }
      await attempt(() => drainTupleOutbox(db, writer, entitiesTuples));
      await attempt(() => drainOutbox(db, publisher));
      if (failures.length > 0) throw failures[0];
    } finally {
      await db.destroy();
    }
  };
}

export const handler = dailyJob({
  connection: () => Resource.EntitiesDatabase,
  publisher,
  writer: entitiesWriter,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("entities"),
});
