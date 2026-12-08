// `npm run purge`: deletes what came from HolidayAPI (ADR 0030), as the
// database's owner. With no `PGHOST`, it purges the local `holidays` as
// `holidays`; otherwise it connects as Postgres's `PG*` variables say, such
// as through a Session Manager port forward to a deployed stage's cluster.
// `--yes` skips the confirmation. See the README's "Licence lapsed".
import { createDb } from "@poc/db";
import { ownerConnection } from "@poc/db/local";
import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import pg from "pg";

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
      `Purged ${where}: ${purged.holidays} Holidays, ${purged.changes} Changes, ${purged.regions} Regions and ${purged.syncs} Sync runs deleted.`,
    );
  } else {
    console.log("Nothing purged.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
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
