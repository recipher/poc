import type { Kysely } from "kysely";
import { afterAll, inject } from "vitest";

import { createDb } from "../create-db.ts";
import {
  appConnection,
  ownerConnection,
  roleConnection,
} from "../local/constants.ts";
import { asSuperuser } from "../local/provision.ts";
import { copyName } from "./names.ts";
import "./provided.ts";

let copy: Promise<string> | undefined;
const connections = new Map<string, Kysely<unknown>>();

/** Copies this run's template into a database of the test file's own. */
async function createCopy(): Promise<string> {
  const { app, runId, template } = inject("pocTestDatabase");
  const database = copyName(app, runId);
  await asSuperuser(async (client) => {
    // Copying fails while anything else, such as another copy, reads the template.
    await client.query("select pg_advisory_lock(hashtext($1))", [template]);
    try {
      await client.query(
        `create database ${client.escapeIdentifier(database)} template ${client.escapeIdentifier(template)} owner ${client.escapeIdentifier(app)}`,
      );
    } finally {
      await client.query("select pg_advisory_unlock(hashtext($1))", [template]);
    }
  });
  return database;
}

/**
 * The test file's own copy of the migrated, seeded database, connected as
 * the read-only `<app>_app`, as the App connects. `{ owner: true }`
 * connects as the owner instead, to change rows or the schema, and `{ role
 * }` as another of the App's roles, such as a delete role. Call it at the
 * top of the file: it closes its connections after the file's tests.
 */
export async function testDb<DB>({
  owner = false,
  role,
}: { owner?: boolean; role?: string } = {}): Promise<Kysely<DB>> {
  const key = owner ? "owner" : (role ?? "app");
  const existing = connections.get(key);
  if (existing) return existing as Kysely<DB>;

  copy ??= createCopy();
  const database = await copy;
  const { app } = inject("pocTestDatabase");
  const db = createDb<DB>(
    owner
      ? ownerConnection(app, database)
      : role
        ? roleConnection(role, database)
        : appConnection(app, database),
    { max: 2 },
  );
  connections.set(key, db as Kysely<unknown>);
  afterAll(() => db.destroy());
  return db;
}
