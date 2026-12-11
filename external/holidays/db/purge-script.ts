// `npm run purge`: deletes what came from HolidayAPI (ADR 0030), as the
// database's owner. With no `PGHOST`, it purges the local `holidays` as
// `holidays`; otherwise it connects as Postgres's `PG*` variables say, such
// as through a Session Manager port forward to a deployed stage's cluster.
// `--yes` skips the confirmation. Under `sst shell`, which links the
// stage's `Bus`, it then publishes the snapshots the purge announced
// (ADR 0056); otherwise they wait in the outbox for `HolidaysOutboxSweep`.
// See the README's "Licence lapsed".
import { createDb } from "@poc/db";
import { drainOutbox } from "@poc/events/server";
import { ownerConnection } from "@poc/db/local";
import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import pg from "pg";

import { publisher } from "../app/lib/publisher.server.ts";
import { holidays } from "./local.ts";
import { purge } from "./purge.ts";
import type { DB } from "./types.ts";

const env = process.env;
const where = env.PGHOST
  ? `${env.PGDATABASE ?? "?"} on ${env.PGHOST}:${env.PGPORT ?? 5432} as ${env.PGUSER ?? "?"}`
  : `the local ${holidays.app} as ${holidays.app}`;

const db = env.PGHOST
  ? new Kysely<DB>({
      // `pg` reads the connection from the `PG*` variables.
      dialect: new PostgresDialect({ pool: new pg.Pool({ max: 1 }) }),
      plugins: [new CamelCasePlugin()],
    })
  : createDb<DB>(ownerConnection(holidays.app), { max: 1 });

try {
  if (await confirmed()) {
    const purged = await purge(db);
    console.log(
      `Purged ${where}: ${purged.holidays} Holidays, ${purged.changes} Changes, ${purged.regions} Regions and ${purged.syncs} Sync runs deleted, and ${purged.announced} Country-years announced again.`,
    );
    await publish();
  } else {
    console.log("Nothing purged.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}

/**
 * Publishes the outbox to the stage's `Bus` when `sst shell` links it, or
 * says the snapshots wait for the sweep. A failed publish leaves the rest in
 * the outbox, and never undoes the purge.
 */
async function publish(): Promise<void> {
  if (!env.SST_RESOURCE_Bus) {
    console.log(
      "No Bus linked: the snapshots wait in the outbox for HolidaysOutboxSweep. Run it under `npx sst shell --stage <stage> --` to publish them now.",
    );
    return;
  }
  try {
    await drainOutbox(db, publisher);
    console.log("Published the snapshots to the Bus.");
  } catch (error) {
    console.error(
      `The purge stands, but not every snapshot was published (${error instanceof Error ? error.message : String(error)}): HolidaysOutboxSweep publishes the rest.`,
    );
    process.exitCode = 1;
  }
}

/** Whether the person running it means to purge `where`. */
async function confirmed(): Promise<boolean> {
  if (process.argv.includes("--yes")) return true;
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question(
      `Delete everything that came from HolidayAPI from ${where}? It can't be undone. Type "purge" to go on: `,
    );
    return answer.trim() === "purge";
  } finally {
    prompt.close();
  }
}
