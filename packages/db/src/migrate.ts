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
 * creates later, but never delete from one, but for `deletable`, nor update
 * one of `addOnly` (ADR 0018). Safe to run any number of times.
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

/** The only tables an App deletes from: what it published goes. */
const deletable = ["outbox", "tuple_outbox"];

/**
 * The tables an App only adds to: its History, what `@poc/tools/keys` keeps,
 * where a changed row would change what a repeated call answers, and Files'
 * evidence of who was handed which file, who could open one, and what became
 * of people's copies (ADRs 0114, 0115).
 */
const addOnly = [
  "history",
  "tool_keys",
  "downloads",
  "transfer_openers",
  "transfer_copy_answers",
  "transfer_copy_settlements",
];

/**
 * The exceptions to `role`'s grants, for the tables of `deletable` and
 * `addOnly` the App has. `migrate` runs it again after the migrations, in
 * case one of them just created any of them.
 */
async function grantExceptions<DB>(db: Kysely<DB>, role: string) {
  const { rows } = await sql<{ name: string }>`
    select name from unnest(${[...deletable, ...addOnly]}::text[]) as name
    where to_regclass('public.' || name) is not null
  `.execute(db);
  for (const { name } of rows) {
    const statement = deletable.includes(name)
      ? sql`grant delete on ${sql.id(name)} to ${sql.id(role)}`
      : sql`revoke update, delete on ${sql.id(name)} from ${sql.id(role)}`;
    await statement.execute(db);
  }
}
