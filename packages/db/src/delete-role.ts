import { sql, type Kysely } from "kysely";

import { retryingRaces } from "./retrying-races.ts";

/**
 * A role that may only delete from one table, such as Service's
 * `service_retention` on `page_views` (ADR 0037), for a job that deletes
 * what an App never does.
 */
export interface DeleteRole {
  /** The role's name, such as `service_retention`. */
  role: string;
  /** The one table it deletes from, in `public`. */
  table: string;
  /**
   * The columns, in snake_case, its deletes filter on. Postgres lets a role
   * `DELETE … WHERE` only on columns it may `SELECT`, so it may read these
   * and no others.
   */
  columns: string[];
}

/**
 * The delete role's step: creates `role`, or resets its password, and lets
 * it connect, delete from `table` and read only `columns`, on nothing else.
 * It revokes whatever else it held, so it can be tightened by changing its
 * `DeleteRole`. Grants nothing on `table` until a migration creates it.
 * Safe to run any number of times; run it as the role that runs the App's
 * role step, which holds `ADMIN` on the roles it creates.
 */
export async function grantDeleteRole<DB>(
  db: Kysely<DB>,
  { role: name, table, columns }: DeleteRole,
  password: string,
): Promise<void> {
  const role = sql.id(name);
  await retryingRaces(() =>
    db.transaction().execute(async (trx) => {
      const existing =
        await sql`select 1 from pg_roles where rolname = ${name}`.execute(trx);
      const verb = sql.raw(existing.rows.length > 0 ? "alter" : "create");
      await sql`${verb} role ${role} login password ${sql.lit(password)}`.execute(
        trx,
      );

      const {
        rows: [{ database, exists }],
      } = await sql<{
        database: string;
        exists: boolean;
      }>`select current_database() as database, to_regclass(${`public.${table}`}) is not null as exists`.execute(
        trx,
      );
      await sql`grant connect on database ${sql.id(database)} to ${role}`.execute(
        trx,
      );
      await sql`grant usage on schema public to ${role}`.execute(trx);
      // Revoking a table's privileges revokes its columns' too.
      await sql`revoke all on all tables in schema public from ${role}`.execute(
        trx,
      );
      if (exists) {
        await sql`grant select (${sql.join(columns.map((column) => sql.id(column)))}), delete on ${sql.id(table)} to ${role}`.execute(
          trx,
        );
      }
    }),
  );
}
