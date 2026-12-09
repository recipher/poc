// The local OpenFGA's container (ADR 0038): its data in an `openfga`
// database in `@poc/db`'s Postgres container.

import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { asSuperuser, up as postgresUp } from "@poc/db/local";
import { PORT } from "@poc/db/local/constants";

import { localApiUrl } from "../keys.ts";

const run = promisify(execFile);

/** OpenFGA's database in the local Postgres. */
const database = "openfga";

function compose(args: string[]) {
  const file = fileURLToPath(new URL("../../compose.yaml", import.meta.url));
  return run("docker", ["compose", "-f", file, ...args], {
    env: { ...process.env, POC_DB_PORT: String(PORT) },
  });
}

function failure(what: string, error: unknown): Error {
  const stderr = (error as { stderr?: string }).stderr;
  return new Error(`${what}${stderr ? `\n${stderr}` : ""}`, { cause: error });
}

/**
 * Starts the local Postgres if it isn't running, creates the `openfga`
 * database if there's none, brings its schema up to date (`openfga
 * migrate`), then starts OpenFGA (`openfga run`) and waits until it's
 * healthy. Fails at once if Docker isn't running.
 */
export async function up(): Promise<void> {
  await postgresUp();
  await asSuperuser(async (client) => {
    const { rowCount } = await client.query(
      "select 1 from pg_database where datname = $1",
      [database],
    );
    if (!rowCount) await client.query(`create database ${database}`);
  });
  try {
    await compose(["run", "--rm", "migrate"]);
  } catch (error) {
    throw failure("Couldn't migrate the local OpenFGA's database.", error);
  }
  try {
    await compose(["up", "--detach", "--wait", "openfga"]);
  } catch (error) {
    throw failure(`Couldn't start the local OpenFGA at ${localApiUrl}.`, error);
  }
}

/**
 * Stops the container. Its data is in the local Postgres, so `-v` deletes
 * nothing here: `db:down -- -v` deletes it with the App databases.
 */
export async function down(args: string[] = []): Promise<void> {
  await compose(["down", ...args]);
}
