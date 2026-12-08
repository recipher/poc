// `npm run erase -w @poc/service -- <sub>`: deletes every Page view by the
// User `sub`, or made while `sub` impersonated someone, as
// `service_retention` (ADR 0037). With no `PGHOST`, it erases from the local
// `service`; otherwise it connects as Postgres's `PG*` variables say, such as
// through a Session Manager port forward to a deployed stage's cluster.
// `--yes` skips the confirmation. See the README's "Retention and erasure".
import { createDb } from "@poc/db";
import { roleConnection } from "@poc/db/local";
import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import pg from "pg";

import { retentionRole } from "./retention-role.ts";
import { erasePageViews } from "./retention.ts";
import type { DB } from "./types.ts";

const env = process.env;
const args = process.argv.slice(2);
const sub = args.find((arg) => arg !== "--yes");

if (!sub || args.filter((arg) => arg !== "--yes").length > 1) {
  console.error("Usage: npm run erase -w @poc/service -- <sub> [--yes]");
  process.exit(1);
}

const where = env.PGHOST
  ? `${env.PGDATABASE ?? "?"} on ${env.PGHOST}:${env.PGPORT ?? 5432} as ${env.PGUSER ?? "?"}`
  : `the local service as ${retentionRole.role}`;

const db = env.PGHOST
  ? new Kysely<DB>({
      // `pg` reads the connection from the `PG*` variables.
      dialect: new PostgresDialect({ pool: new pg.Pool({ max: 1 }) }),
      plugins: [new CamelCasePlugin()],
    })
  : createDb<DB>(roleConnection(retentionRole.role, "service"), { max: 1 });

try {
  if (await confirmed(sub)) {
    const erased = await erasePageViews(db, sub);
    console.log(`Erased ${erased} Page views of ${sub} from ${where}.`);
  } else {
    console.log("Nothing erased.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}

/** Whether the person running it means to erase `sub`'s Page views. */
async function confirmed(sub: string): Promise<boolean> {
  if (args.includes("--yes")) return true;
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question(
      `Delete every Page view by or impersonating ${sub} from ${where}? It can't be undone. Type "erase" to go on: `,
    );
    return answer.trim() === "erase";
  } finally {
    prompt.close();
  }
}
