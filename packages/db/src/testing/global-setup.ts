import { sql, type Kysely } from "kysely";
import type { TestProject } from "vitest/node";

import { createDb } from "../create-db.ts";
import { migrate, type Migrations } from "../migrate.ts";
import { runSeed, type Seed } from "../seed.ts";
import type { DeleteRole } from "../delete-role.ts";
import { appConnection, ownerConnection } from "../local/constants.ts";
import { localDeleteRoles } from "../local/delete-roles.ts";
import { up } from "../local/docker.ts";
import { asSuperuser, dropDatabase, provision } from "../local/provision.ts";
import "./provided.ts";
import { newRunId, runPrefix, startedAt, templateName } from "./names.ts";

export interface DatabaseSetupOptions {
  app: string;
  migrations: Migrations;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each App's seed has its own Database type.
  seed: Seed<any>;
  deleteRoles?: DeleteRole[];
}

/** Crashed runs' databases older than this are dropped. */
const STALE_AFTER_MS = 60 * 60 * 1000;

/**
 * A Vitest globalSetup: brings the container up, then builds a migrated,
 * seeded template for this run that `testDb()` copies for each test file.
 * Teardown drops the copies and the template.
 *
 * ```ts
 * // vitest.global-setup.ts
 * export default databaseSetup({ app: "worker", migrations, seed });
 * ```
 */
export function databaseSetup({
  app,
  migrations,
  seed,
  deleteRoles,
}: DatabaseSetupOptions) {
  return async function setup(project: TestProject) {
    await up();
    await provision(app);
    await dropStale(app);

    const runId = newRunId();
    const template = templateName(app, runId);
    const teardown = () => dropRun(app, runId);

    try {
      await asSuperuser((client) =>
        client.query(
          `create database ${client.escapeIdentifier(template)} owner ${client.escapeIdentifier(app)}`,
        ),
      );
      const db = createDb(ownerConnection(app, template), { max: 1 });
      try {
        await migrate(db, {
          app,
          appPassword: appConnection(app).password,
          migrations,
          deleteRoles: localDeleteRoles(deleteRoles),
        });
        await runSeed(db, seed);
        await emptyTupleOutbox(db);
      } finally {
        // A template can't be copied while anything is connected to it.
        await db.destroy();
      }
    } catch (error) {
      await teardown();
      throw error;
    }

    project.provide("pocTestDatabase", { app, runId, template });
    return teardown;
  };
}

/**
 * Empties the template's tuple outbox, if it has one. A deployed migrator
 * drains what the migrations and seed enqueue, such as a tuple backfill of
 * every seeded record, so a deployed database starts with none; a template
 * never drains, and without this each test file's first write would drain
 * the whole backfill in its own request. A test that wants rows there adds
 * them.
 */
async function emptyTupleOutbox(db: Kysely<unknown>): Promise<void> {
  const {
    rows: [{ table }],
  } = await sql<{
    table: string | null;
  }>`select to_regclass('public.tuple_outbox')::text as table`.execute(db);
  if (table !== null) await sql`delete from tuple_outbox`.execute(db);
}

async function testDatabases(app: string): Promise<string[]> {
  return asSuperuser(async (client) => {
    const { rows } = await client.query<{ datname: string }>(
      "select datname from pg_database where starts_with(datname, $1)",
      [`${app}_test_`],
    );
    return rows.map((row) => row.datname);
  });
}

async function dropAll(databases: string[]): Promise<void> {
  if (databases.length === 0) return;
  await asSuperuser(async (client) => {
    for (const database of databases) await dropDatabase(client, database);
  });
}

async function dropRun(app: string, runId: string): Promise<void> {
  const prefix = runPrefix(app, runId);
  await dropAll(
    (await testDatabases(app)).filter((name) => name.startsWith(prefix)),
  );
}

async function dropStale(app: string): Promise<void> {
  const cutoff = Date.now() - STALE_AFTER_MS;
  await dropAll(
    (await testDatabases(app)).filter((name) => {
      const started = startedAt(app, name);
      return started !== undefined && started < cutoff;
    }),
  );
}
