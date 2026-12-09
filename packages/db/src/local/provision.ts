import pg from "pg";

import { superuserConnection } from "./constants.ts";

/** Runs `fn` on a superuser connection to the container's `postgres` database. */
export async function asSuperuser<T>(
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client(superuserConnection());
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** A concurrent run created it first. */
const alreadyExists = new Set(["42710", "42P04"]);

async function ignoringDuplicates(
  client: pg.Client,
  query: string,
): Promise<void> {
  try {
    await client.query(query);
  } catch (error) {
    if (!alreadyExists.has((error as { code?: string }).code ?? ""))
      throw error;
  }
}

/**
 * Creates the App's owner role (with `CREATEROLE`, for the role step) and
 * its database, if they don't exist. Safe to run any number of times, and
 * at once: concurrent test runs each provision their App, and two `alter
 * role`s of one role fail with "tuple concurrently updated", so each run
 * waits for the other on a lock in the `postgres` database. A session lock,
 * not a transaction's: `create database` can't run in a transaction.
 */
export async function provision(app: string): Promise<void> {
  await asSuperuser(async (client) => {
    const lock = `poc:provision:${app}`;
    await client.query("select pg_advisory_lock(hashtext($1))", [lock]);
    try {
      const role = client.escapeIdentifier(app);
      const roles = await client.query(
        "select 1 from pg_roles where rolname = $1",
        [app],
      );
      await ignoringDuplicates(
        client,
        `${roles.rowCount ? "alter" : "create"} role ${role} login createrole password ${client.escapeLiteral(app)}`,
      );

      const databases = await client.query(
        "select 1 from pg_database where datname = $1",
        [app],
      );
      if (!databases.rowCount) {
        await ignoringDuplicates(
          client,
          `create database ${role} owner ${role}`,
        );
      }
    } finally {
      await client.query("select pg_advisory_unlock(hashtext($1))", [lock]);
    }
  });
}

/** Drops a database, closing anything connected to it. */
export async function dropDatabase(
  client: pg.Client,
  database: string,
): Promise<void> {
  await client.query(
    `drop database if exists ${client.escapeIdentifier(database)} with (force)`,
  );
}
