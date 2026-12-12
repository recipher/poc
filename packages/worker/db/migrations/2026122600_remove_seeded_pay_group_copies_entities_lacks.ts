import { sql, type Kysely } from "kysely";

/**
 * The ids of Entities' 15 seeded Pay groups, as Worker's seed once wrote
 * its Copy of them on every stage.
 */
const seededPayGroupIds = Array.from(
  { length: 15 },
  (_, index) => `01KJ4M8Z2B3W5Q6R7T8V9PG${String(index + 1).padStart(3, "0")}`,
);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A one-off repair, though a Copy is otherwise never deleted from. Worker's
  // seed wrote its Copy of Entities' seeded Pay groups on every stage, but on
  // a stage where Entities' Pay groups migration had already given a Legal
  // Entity a Pay group of a seeded one's name, under another id, Entities'
  // seed skipped the seeded one, so Entities never had it, and Worker's
  // choices offered that Pay group twice. This removes a seeded Pay group's
  // Copy wherever another Pay group of its Legal Entity has its name,
  // ignoring case, unless a Worker is paid in it. Where Entities has the
  // seeded one, there's no other of its name, so it stays.
  await sql`
    delete from pay_group_copies as seeded
    where seeded.id in (${sql.join(seededPayGroupIds)})
      and exists (
        select 1 from pay_group_copies as other
        where other.id <> seeded.id
          and other.legal_entity_id = seeded.legal_entity_id
          and lower(other.name) = lower(seeded.name)
      )
      and not exists (
        select 1 from workers where workers.pay_group_id = seeded.id
      )
  `.execute(db);
}

// What it removed was never Entities': nothing to put back.
export async function down(): Promise<void> {}
