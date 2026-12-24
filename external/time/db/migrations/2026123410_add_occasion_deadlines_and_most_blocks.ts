import { sql, type Kysely } from "kysely";

/** A Deadline whole or not at all, at most 18 years, by its columns' prefix. */
const deadlineWhole = (prefix: string) => {
  const [by, count, unit] = ["by", "count", "unit"].map((part) =>
    sql.raw(`${prefix}deadline_${part}`),
  );
  return sql`
    (${by} is null) = (${count} is null)
    and (${by} is null) = (${unit} is null)
    and (${count} <= case ${unit}
      when 'weeks' then 939 when 'months' then 216 else 18 end) is not false
  `;
};

/**
 * Clears a `policy_types` row's per-Occasion `columns` when the server a
 * deploy behind writes it, as 2026123380 says.
 */
const clearsOnReplace = (columns: readonly string[]) => sql`
  create or replace function policy_types_occasion_replaced() returns trigger
  language plpgsql as $$
  begin
    if new.occasion_gives is not null
      and (new.withdrawn or new.counts or new.window_opens_weeks is not null
        or new.pro_rate is null) then
      ${sql.raw(columns.map((column) => `new.${column} := null;`).join("\n"))}
    end if;
    return new;
  end
  $$
`;

const amountColumns = [
  "occasion_gives",
  "occasion_allowance",
  "occasion_allowance_minutes",
];

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // An Occasion's Deadline (ADR 0103): to start by, or to finish by, some
  // weeks, months or years from its date, at most 18 years, all three null
  // for none; and the most Blocks it's usually taken in, null for any
  // number. On the Policy's row for a Type counted per Occasion, and fixed
  // on each Occasion when it's made. One made before has neither.
  //
  // Expand only (ADR 0012): every column is nullable, and the server a
  // deploy behind reads and writes neither table's new ones.
  await db.schema
    .alterTable("policy_types")
    .addColumn("occasion_deadline_by", "text", (col) =>
      col.check(sql`occasion_deadline_by in ('start', 'finish')`),
    )
    .addColumn("occasion_deadline_count", "smallint", (col) =>
      col.check(sql`occasion_deadline_count >= 1`),
    )
    .addColumn("occasion_deadline_unit", "text", (col) =>
      col.check(sql`occasion_deadline_unit in ('weeks', 'months', 'years')`),
    )
    .addColumn("occasion_most_blocks", "smallint", (col) =>
      col.check(sql`occasion_most_blocks between 1 and 99`),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_occasion_deadline_check",
      sql`
        (occasion_gives is not null
          or (occasion_deadline_by is null and occasion_most_blocks is null))
        and ${deadlineWhole("occasion_")}
      `,
    )
    .execute();
  await clearsOnReplace([
    ...amountColumns,
    "occasion_deadline_by",
    "occasion_deadline_count",
    "occasion_deadline_unit",
    "occasion_most_blocks",
  ]).execute(db);

  await db.schema
    .alterTable("occasions")
    .addColumn("deadline_by", "text", (col) =>
      col.check(sql`deadline_by in ('start', 'finish')`),
    )
    .addColumn("deadline_count", "smallint", (col) =>
      col.check(sql`deadline_count >= 1`),
    )
    .addColumn("deadline_unit", "text", (col) =>
      col.check(sql`deadline_unit in ('weeks', 'months', 'years')`),
    )
    .addColumn("most_blocks", "smallint", (col) =>
      col.check(sql`most_blocks between 1 and 99`),
    )
    .execute();
  await db.schema
    .alterTable("occasions")
    .addCheckConstraint("occasions_deadline_check", deadlineWhole(""))
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("occasions")
    .dropConstraint("occasions_deadline_check")
    .execute();
  await db.schema
    .alterTable("occasions")
    .dropColumn("deadline_by")
    .dropColumn("deadline_count")
    .dropColumn("deadline_unit")
    .dropColumn("most_blocks")
    .execute();
  await clearsOnReplace(amountColumns).execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_occasion_deadline_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("occasion_deadline_by")
    .dropColumn("occasion_deadline_count")
    .dropColumn("occasion_deadline_unit")
    .dropColumn("occasion_most_blocks")
    .execute();
}
