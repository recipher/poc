import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): new tables the old server never reads.
  //
  // An Account's Closures and Worked Holidays (ADR 0063): each a date, at
  // most one of each per Account and date, a Closure with a name if one is
  // given. That a date isn't both is the App's to refuse, under the
  // Account's row lock. Each add or remove is a Change to the Account, so a
  // row holds no version of its own. The Account's id needs no foreign key:
  // Accounts are never deleted.
  await db.schema
    .createTable("account_closures")
    .addColumn("account_id", "text", (col) => col.notNull())
    .addColumn("date", "date", (col) => col.notNull())
    // No blank name: none is null.
    .addColumn("name", "text", (col) => col.check(sql`btrim(name) <> ''`))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addPrimaryKeyConstraint("account_closures_pkey", ["account_id", "date"])
    .execute();
  await db.schema
    .createTable("account_worked_holidays")
    .addColumn("account_id", "text", (col) => col.notNull())
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addPrimaryKeyConstraint("account_worked_holidays_pkey", [
      "account_id",
      "date",
    ])
    .execute();

  // Removing either deletes it: an exception to `account_app` deleting only
  // from its outboxes. The role step never revokes it, and runs before the
  // migrations, so the role is there, but not where `npm run db:types`
  // migrates a database of its own, which has no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'account_app') then
        grant delete on account_closures, account_worked_holidays to account_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("account_worked_holidays").execute();
  await db.schema.dropTable("account_closures").execute();
}
