// A Pay group's Off-cycles (ADR 0089) as `off_cycles` holds them, with
// the Milestone set each uses, and the name check across them and the
// Pay group's Supplementary cycles.
import { sql, type Kysely, type Selectable, type SqlBool } from "kysely";

import type { DB, OffCycles } from "../../db/types.ts";
import type { MilestoneSetKind } from "../lib/milestone-sets.ts";
import type { OffCycle } from "../lib/off-cycles.ts";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets.ts";

import type { NameHolder } from "./writes.server.ts";

/** An Off-cycle's columns, as the pages show it. */
export const offCycleColumns = [
  "id",
  "payGroupId",
  "name",
  "payDate",
  "milestoneSetId",
  "archived",
  "createdAt",
] as const;

/** An `off_cycles` row, as `offCycleColumns` reads it. */
type OffCycleRow = Pick<
  Selectable<OffCycles>,
  (typeof offCycleColumns)[number]
>;

/** The Off-cycle a row holds. */
export function offCycleOf(row: OffCycleRow): OffCycle {
  return {
    id: row.id,
    payGroupId: row.payGroupId,
    name: row.name,
    payDate: row.payDate,
    milestoneSetId: row.milestoneSetId,
    archived: row.archived,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * `milestoneSetKindOf` in SQL, for the `legal_entities` row a query joins.
 */
const legalEntityKind = sql<MilestoneSetKind>`case when legal_entities.account_id is null then ${sql.lit(milestoneSetKindOf(null))} else ${sql.lit(milestoneSetKindOf(""))} end`;

/**
 * The Off-cycles, each with the Milestone set it uses: its own, else the
 * Off-cycle pool's default of its Pay group's kind. The one place an
 * Off-cycle's effective set is worked out.
 */
export function offCyclesWithMilestoneSets(db: Kysely<DB>) {
  return db
    .selectFrom("offCycles")
    .innerJoin("payGroups", "payGroups.id", "offCycles.payGroupId")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("milestoneSets as defaults", (join) =>
      join
        .on("defaults.frequency", "is", null)
        .on("defaults.isDefault", "=", true)
        .on("defaults.kind", "=", legalEntityKind),
    )
    .leftJoin("milestoneSets as effective", (join) =>
      join.on(
        sql<SqlBool>`effective.id = coalesce(off_cycles.milestone_set_id, defaults.id)`,
      ),
    )
    .select(offCycleColumns.map((column) => `offCycles.${column}` as const))
    .select([
      "effective.id as effectiveId",
      "effective.name as effectiveName",
      "effective.archived as effectiveArchived",
    ]);
}

/**
 * An Off-cycle's fields as its Changes hold them (record kind
 * `off-cycle`): whose it is, its name, its picked Pay date, its Milestone
 * set by name or "Default", and whether it's Archived, with its `id` and
 * `version`.
 */
export function offCycleChangeFields(
  offCycle: OffCycle & { version: number; milestoneSet: string },
) {
  const { id, version, payGroupId, name, payDate, milestoneSet, archived } =
    offCycle;
  return { id, version, payGroupId, name, payDate, milestoneSet, archived };
}

/**
 * The Pay group `payGroupId`'s Supplementary cycle or Off-cycle, other
 * than `except`, whose name is `name`, ignoring case, Archived or not, in
 * `db`, its Supplementary cycles first: what a name clashes with. Each
 * table's own index holds its rows; read under the Pay group's lock, this
 * holds across the two.
 */
export async function cycleNameHolderOf(
  db: Kysely<DB>,
  payGroupId: string,
  name: string,
  except?: string,
): Promise<NameHolder | undefined> {
  for (const table of ["supplementaryCycles", "offCycles"] as const) {
    let query = db
      .selectFrom(table)
      .select(["name", "archived"])
      .where("payGroupId", "=", payGroupId)
      .where(sql`lower(name)`, "=", sql`lower(${name})`);
    if (except) query = query.where("id", "<>", except);
    const holder = await query.executeTakeFirst();
    if (holder) return holder;
  }
  return undefined;
}
