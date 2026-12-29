import { sql, type Kysely } from "kysely";

import { retryingRaces } from "./retrying-races.ts";

/**
 * A role for a job that deletes what an App never does, such as Service's
 * `service_retention` on `page_views` (ADR 0037). It may do what `tables`
 * says and nothing else.
 */
export interface DeleteRole {
  role: string;
  tables: Record<string, TableGrants>;
}

/** Columns are in snake_case. */
interface TableGrants {
  /**
   * The columns it may read. Postgres lets a role filter what it deletes or
   * updates only on columns it may `SELECT`, so list those, and no others:
   * none for a table it only adds to, such as an `outbox`.
   */
  select?: string[];
  delete?: true;
  /**
   * The columns it may update, if any. Holding one also lets it lock a row,
   * which `SELECT … FOR UPDATE` needs.
   */
  update?: string[];
  insert?: true;
}

/**
 * Revokes whatever else the role held so it can be tightened by changing its
 * `DeleteRole`. Safe to run any number of times; run as a role holding `ADMIN`
 * on the roles it creates.
 */
export async function grantDeleteRole<DB>(
  db: Kysely<DB>,
  { role: name, tables }: DeleteRole,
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
        rows: [{ database }],
      } = await sql<{
        database: string;
      }>`select current_database() as database`.execute(trx);
      await sql`grant connect on database ${sql.id(database)} to ${role}`.execute(
        trx,
      );
      await sql`grant usage on schema public to ${role}`.execute(trx);
      // Revoking a table's privileges revokes its columns' too.
      await sql`revoke all on all tables in schema public from ${role}`.execute(
        trx,
      );
      for (const [table, grants] of Object.entries(tables)) {
        const {
          rows: [{ exists }],
        } = await sql<{
          exists: boolean;
        }>`select to_regclass(${`public.${table}`}) is not null as exists`.execute(
          trx,
        );
        if (!exists) continue;
        await sql`grant ${sql.join(privileges(grants))} on ${sql.id(table)} to ${role}`.execute(
          trx,
        );
      }
    }),
  );
}

function privileges({ select, update, insert, delete: deletes }: TableGrants) {
  const columns = (names: string[]) =>
    sql.join(names.map((name) => sql.id(name)));
  return [
    ...(select ? [sql`select (${columns(select)})`] : []),
    ...(update ? [sql`update (${columns(update)})`] : []),
    ...(insert ? [sql`insert`] : []),
    ...(deletes ? [sql`delete`] : []),
  ];
}
