import { sql, type Kysely } from "kysely";
import { Migrator, type Migration } from "kysely/migration";

import { appRole } from "./app-role.ts";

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
}

/**
 * Runs the role step, then the App's migrations. `db` connects as the
 * database's owner. Throws the migration's error: a failed batch is rolled
 * back as a whole. Returns the name of the latest migration applied.
 */
export async function migrate<DB>(
  db: Kysely<DB>,
  { app, appPassword, migrations, direction = "latest" }: MigrateOptions,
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
 * which is insert-only (ADR 0018). Safe to run any number of times.
 */
export async function grantAppRole<DB>(
  db: Kysely<DB>,
  app: string,
  password: string,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await roleStep(db, app, password);
    } catch (error) {
      if (attempt >= 5 || !racedAnotherRoleStep(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }
}

/**
 * Roles and database grants live in catalogs every database shares, so a
 * role step on another database at the same moment can collide with this
 * one. Its transaction rolls back whole, so it's safe to run again.
 */
function racedAnotherRoleStep(error: unknown): boolean {
  const { code, message } = error as { code?: string; message?: string };
  return (
    code === "42710" || // duplicate_object: it created the role first
    code === "23505" || // unique_violation, the same, caught lower down
    (code === "XX000" && /concurrently/.test(message ?? ""))
  );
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
 * delete from its `outbox`, the only table an App deletes from, and may
 * never update its `history`, which only grows. `migrate` runs it again
 * after the migrations, in case one of them just created either.
 */
async function grantExceptions<DB>(db: Kysely<DB>, role: string) {
  const {
    rows: [{ outbox, history }],
  } = await sql<{
    outbox: string | null;
    history: string | null;
  }>`select to_regclass('public.outbox')::text as outbox, to_regclass('public.history')::text as history`.execute(
    db,
  );
  if (outbox !== null) {
    await sql`grant delete on outbox to ${sql.id(role)}`.execute(db);
  }
  if (history !== null) {
    await sql`revoke update, delete on history from ${sql.id(role)}`.execute(
      db,
    );
  }
}
