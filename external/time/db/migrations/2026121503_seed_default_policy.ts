import { randomBytes } from "node:crypto";
import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code, so
// the Change's fields are written out here as the App keys them today.

const system = { id: "system", name: "System", email: "" };

/** A ULID: the time in ms, then 80 random bits, in Crockford's base 32. */
function ulid(): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let time = Date.now();
  let head = "";
  for (let i = 0; i < 10; i++) {
    head = alphabet[time % 32] + head;
    time = Math.floor(time / 32);
  }
  const bits = [...randomBytes(10)]
    .map((byte) => byte.toString(2).padStart(8, "0"))
    .join("");
  let tail = "";
  for (let i = 0; i < 80; i += 5) {
    tail += alphabet[parseInt(bits.slice(i, i + 5), 2)];
  }
  return head + tail;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Default Policy, which always exists: its Leave year starting on 1
  // January, setting no Type, made by System, with its Added Change in
  // Time's History, record kind `policy`. Production gets it too. A
  // database that already has one keeps it.
  const { rows } = await sql`
    select 1 from policies where country is null
  `.execute(db);
  if (rows.length > 0) return;

  const id = ulid();
  await db
    .insertInto("policies")
    .values({
      id,
      leave_year_month: 1,
      leave_year_day: 1,
      created_by: JSON.stringify(system),
      updated_by: JSON.stringify(system),
    })
    .execute();
  await db
    .insertInto("history")
    .values({
      id: ulid(),
      record_kind: "policy",
      record_id: id,
      version: 1,
      kind: "added",
      author: JSON.stringify(system),
      before: null,
      // As `@poc/history`'s `addChange` stores an App's: the Policy's id
      // and version are the Change's `record_id` and `version`, never in
      // `after`.
      after: JSON.stringify({
        country: null,
        accountId: null,
        leaveYearMonth: 1,
        leaveYearDay: 1,
        removed: false,
      }),
    })
    .execute();
}

// Nothing to undo: the tables' own migration drops them.
export async function down(): Promise<void> {}
