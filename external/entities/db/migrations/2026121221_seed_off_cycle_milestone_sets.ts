import { randomBytes } from "node:crypto";
import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code, so
// the kinds, names and Change fields are written out here as the App keys
// them today.

const kinds = [
  ["internal", "Internal"],
  ["external", "External"],
] as const;

const system = { id: "system", name: "System", email: "" };

/** The Pay date alone, as every default starts. */
const payDate = {
  name: "Pay date",
  side: "pay-date",
  days: 0,
  role: null,
  legalEntity: true,
  account: false,
  payrollProvider: false,
  operationsTeam: false,
};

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
  // The Off-cycle milestone set pool's two defaults, its frequency null,
  // one per kind, named "Off-cycle (Internal)" and "Off-cycle (External)",
  // each with version 1 holding the Pay date alone, made by System, and its
  // Added Change in Entities' History, record kind `milestone-set`, as
  // v1's defaults have. A kind the pool already has a default of keeps it.
  // Expand only (ADR 0012): the server a deploy behind lists them, and
  // nothing it writes can name one.
  for (const [kind, kindName] of kinds) {
    const { rows } = await sql`
      select 1 from milestone_sets
      where frequency is null and kind = ${kind} and is_default
    `.execute(db);
    if (rows.length > 0) continue;

    const id = ulid();
    const versionId = ulid();
    const name = `Off-cycle (${kindName})`;
    await db
      .insertInto("milestone_sets")
      .values({
        id,
        name,
        frequency: null,
        kind,
        is_default: true,
        created_by: JSON.stringify(system),
        updated_by: JSON.stringify(system),
      })
      .execute();
    await db
      .insertInto("milestone_set_versions")
      .values({
        id: versionId,
        milestone_set_id: id,
        number: 1,
        made_by: JSON.stringify(system),
      })
      .execute();
    await db
      .insertInto("milestones")
      .values({
        version_id: versionId,
        position: 0,
        side: payDate.side,
        name: payDate.name,
        days: payDate.days,
        role: payDate.role,
        legal_entity: payDate.legalEntity,
        account: payDate.account,
        payroll_provider: payDate.payrollProvider,
        operations_team: payDate.operationsTeam,
      })
      .execute();
    await db
      .insertInto("history")
      .values({
        id: ulid(),
        record_kind: "milestone-set",
        record_id: id,
        version: 1,
        kind: "added",
        author: JSON.stringify(system),
        before: null,
        // As `@poc/history`'s `addChange` stores an App's: the set's id
        // and version are the Change's `record_id` and `version`, never in
        // `after`. A null frequency is the Off-cycle pool.
        after: JSON.stringify({
          name,
          frequency: null,
          kind,
          default: true,
          archived: false,
          milestones: [payDate],
          milestoneSetVersion: 1,
        }),
      })
      .execute();
  }
}

// Nothing to undo: a set, once seeded, may be named, and a later edit may
// have made it an Administrator's.
export async function down(): Promise<void> {}
