import { sql, type Kysely } from "kysely";
import { Migrator, type Migration } from "kysely/migration";

import { appRole } from "./app-role.ts";
import { grantDeleteRole, type DeleteRole } from "./delete-role.ts";
import { retryingRaces } from "./retrying-races.ts";

/** An App's migrations, keyed by their timestamp-prefixed names. */
export type Migrations = Record<string, Migration>;

export interface MigrateOptions {
  /** The App's name, which is also its owner role's and database's. */
  app: string;
  /** The password `<app>_app` gets. */
  appPassword: string;
  migrations: Migrations;
  /** `latest` (the default) applies every pending migration; `down` reverts the last one. */
  direction?: "latest" | "down";
  /**
   * The App's delete roles, each with the password it gets, whose step
   * runs after the migrations, once their tables exist.
   */
  deleteRoles?: (DeleteRole & { password: string })[];
}

/**
 * Runs the role step, then the App's migrations, then each delete role's
 * step. `db` connects as the database's owner. Throws the migration's error: a failed batch is rolled
 * back as a whole. Returns the name of the latest migration applied.
 */
export async function migrate<DB>(
  db: Kysely<DB>,
  {
    app,
    appPassword,
    migrations,
    direction = "latest",
    deleteRoles = [],
  }: MigrateOptions,
): Promise<{ migration: string | undefined }> {
  await grantAppRole(db, app, appPassword);

  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => migrations },
  });
  const { error } =
    direction === "down"
      ? await migrator.migrateDown()
      : await migrator.migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(String(error));
  // A migration may just have created the outbox or the History.
  await grantExceptions(db, appRole(app));
  for (const { password, ...deleteRole } of deleteRoles) {
    await grantDeleteRole(db, deleteRole, password);
  }

  const applied = (await migrator.getMigrations()).filter(
    (migration) => migration.executedAt,
  );
  return { migration: applied.at(-1)?.name };
}

/**
 * The role step: creates `<app>_app`, or resets its password, and lets it
 * read, insert into and update every table, today's and those the owner
 * creates later, but never delete from one, with two exceptions
 * (`@poc/events`): it may delete from the App's `outbox`, whose drain
 * deletes the Events it published, and may never update its `history`,
 * which is insert-only (ADR 0018), its `tool_keys` or its `downloads`. Safe
 * to run any number of times.
 */
export async function grantAppRole<DB>(
  db: Kysely<DB>,
  app: string,
  password: string,
): Promise<void> {
  await retryingRaces(() => roleStep(db, app, password));
}

async function roleStep<DB>(
  db: Kysely<DB>,
  app: string,
  password: string,
): Promise<void> {
  const name = appRole(app);
  const role = sql.id(name);
  await db.transaction().execute(async (trx) => {
    const existing =
      await sql`select 1 from pg_roles where rolname = ${name}`.execute(trx);
    const verb = sql.raw(existing.rows.length > 0 ? "alter" : "create");
    await sql`${verb} role ${role} login password ${sql.lit(password)}`.execute(
      trx,
    );

    const {
      rows: [{ database }],
    } = await sql<{
      database: string;
    }>`select current_database() as database`.execute(trx);
    await sql`grant connect on database ${sql.id(database)} to ${role}`.execute(
      trx,
    );
    await sql`grant usage on schema public to ${role}`.execute(trx);
    await sql`alter default privileges in schema public grant select, insert, update on tables to ${role}`.execute(
      trx,
    );
    await sql`grant select, insert, update on all tables in schema public to ${role}`.execute(
      trx,
    );
    await grantExceptions(trx, name);
  });
}

/**
 * The exceptions to `role`'s grants, for the tables the App has: it may
 * delete from its `outbox` and its `tuple_outbox`, the only tables an App
 * deletes from, and may never update its `history`, which only grows, its
 * `tool_keys` (`@poc/tools/keys`), where a changed row would change what a
 * repeated call answers, or its `downloads`, Files' record of who was handed
 * which file (ADR 0114).
 * `migrate` runs it again after the migrations, in case one of them just
 * created any of them.
 */
async function grantExceptions<DB>(db: Kysely<DB>, role: string) {
  const {
    rows: [{ outbox, tupleOutbox, history, toolKeys, downloads }],
  } = await sql<{
    outbox: string | null;
    tupleOutbox: string | null;
    history: string | null;
    toolKeys: string | null;
    downloads: string | null;
  }>`select to_regclass('public.outbox')::text as outbox, to_regclass('public.tuple_outbox')::text as tuple_outbox, to_regclass('public.history')::text as history, to_regclass('public.tool_keys')::text as tool_keys, to_regclass('public.downloads')::text as downloads`.execute(
    db,
  );
  if (outbox !== null) {
    await sql`grant delete on outbox to ${sql.id(role)}`.execute(db);
  }
  if (tupleOutbox !== null) {
    await sql`grant delete on tuple_outbox to ${sql.id(role)}`.execute(db);
  }
  if (history !== null) {
    await sql`revoke update, delete on history from ${sql.id(role)}`.execute(
      db,
    );
  }
  if (toolKeys !== null) {
    await sql`revoke update, delete on tool_keys from ${sql.id(role)}`.execute(
      db,
    );
  }
  if (downloads !== null) {
    await sql`revoke update, delete on downloads from ${sql.id(role)}`.execute(
      db,
    );
  }
}
