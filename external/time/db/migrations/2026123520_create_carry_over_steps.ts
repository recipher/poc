import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Steps a Carry-over's Leave year closed by (ADR 0105), with which
  // Leave year they count from and the Type's own Allowance, what it gives
  // before the first. `allowance` stays the one they gave the year, which
  // is all the server a deploy behind reads. All null, and no Steps, for a
  // Type without any, as for one made before this or by that server
  // (ADR 0012).
  await db.schema
    .alterTable("carry_overs")
    .addColumn("steps_count_from", "text", (col) =>
      col.check(sql`steps_count_from in ('reachedIn', 'next')`),
    )
    .addColumn("own_allowance", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`own_allowance >= 0 and own_allowance * 2 = trunc(own_allowance * 2)`,
      ),
    )
    .addColumn("own_allowance_minutes", "integer", (col) =>
      col.check(sql`own_allowance_minutes >= 0`),
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_steps_check",
      sql`
        case
          when steps_count_from is null
            then own_allowance is null and own_allowance_minutes is null
          when unit = 'hours'
            then own_allowance is null and own_allowance_minutes is not null
          else own_allowance is not null and own_allowance_minutes is null
        end
      `,
    )
    .execute();

  await db.schema
    .createTable("carry_over_steps")
    .addColumn("carry_over_id", "text", (col) =>
      col.notNull().references("carry_overs.id").onDelete("cascade"),
    )
    .addColumn("months", "smallint", (col) =>
      col.notNull().check(sql`months between 1 and 600`),
    )
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.check(sql`allowance > 0 and allowance * 2 = trunc(allowance * 2)`),
    )
    .addColumn("allowance_minutes", "integer", (col) =>
      col.check(sql`allowance_minutes > 0`),
    )
    .addPrimaryKeyConstraint("carry_over_steps_pkey", [
      "carry_over_id",
      "months",
    ])
    .addCheckConstraint(
      "carry_over_steps_amount_check",
      sql`(allowance is null) <> (allowance_minutes is null)`,
    )
    .execute();

  // Never changed, as no Policy change reaches a closed year. A trigger,
  // as the role step grants update on every table at each deploy. Removed
  // only with their Carry-over.
  await sql`
    create function carry_over_steps_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'a Carry-over''s Steps are never changed'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger carry_over_steps_insert_only before update on carry_over_steps
    for each row execute function carry_over_steps_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("carry_over_steps").execute();
  await sql`drop function carry_over_steps_insert_only()`.execute(db);
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_steps_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("steps_count_from")
    .dropColumn("own_allowance")
    .dropColumn("own_allowance_minutes")
    .execute();
}
