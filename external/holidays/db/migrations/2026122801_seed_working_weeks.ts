import { randomBytes } from "node:crypto";
import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code, so
// the Working weeks and Change fields are written out here as the App keys
// them today.

const system = { id: "system", name: "System", email: "" };

const sundayToThursday = [1, 2, 3, 4, 7];

/**
 * The 13 Countries timeanddate.com lists with a Working week other than
 * Monday to Friday (ADR 0122), as ISO weekdays, Monday (1) to Sunday (7),
 * in order. It lists the UAE as Monday to Friday, so the UAE isn't here.
 */
const workingWeeks: [country: string, days: number[]][] = [
  ["SA", sundayToThursday],
  ["OM", sundayToThursday],
  ["KW", sundayToThursday],
  ["QA", sundayToThursday],
  ["BH", sundayToThursday],
  ["IL", sundayToThursday],
  ["JO", sundayToThursday],
  ["SY", sundayToThursday],
  ["EG", sundayToThursday],
  ["BD", sundayToThursday],
  // Saturday to Thursday.
  ["IR", [1, 2, 3, 4, 6, 7]],
  // Sunday to Friday.
  ["NP", [1, 2, 3, 4, 5, 7]],
  // Monday to Thursday, and Saturday.
  ["BN", [1, 2, 3, 4, 6]],
];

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
  // Each Working week, made by System, with its Added Change in Holidays'
  // History, record kind `working-week`. Every stage gets them, production
  // included (ADR 0122). None is announced: `npm run announce` does that
  // once this deploy is in, at version 1, which replaces what Entities' and
  // Time's Copies held before.
  for (const [country, days] of workingWeeks) {
    const id = ulid();
    await db
      .insertInto("working_weeks")
      .values({
        id,
        country,
        days,
        created_by: JSON.stringify(system),
        updated_by: JSON.stringify(system),
      })
      .execute();
    await db
      .insertInto("history")
      .values({
        id: ulid(),
        record_kind: "working-week",
        record_id: id,
        version: 1,
        kind: "added",
        author: JSON.stringify(system),
        before: null,
        // As `@poc/history`'s `addChange` stores an App's: the Working
        // week's id and version are the Change's `record_id` and
        // `version`, never in `after`.
        after: JSON.stringify({ country, days, removed: false }),
      })
      .execute();
  }
}

// Nothing to undo: the table's own migration drops it.
export async function down(): Promise<void> {}
