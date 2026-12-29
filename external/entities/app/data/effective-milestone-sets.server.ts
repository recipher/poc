// The Milestone set a Supplementary cycle or an Off-cycle uses: its own,
// else the default of its Pay group's kind for what it is, its Pay
// frequency's for a Supplementary cycle, the Off-cycle pool's (no
// frequency) for an Off-cycle. The one place either's effective set is
// worked out.
import { sql, type Kysely, type SqlBool } from "kysely";

import type { DB } from "../../db/types.ts";
import { legalEntityMilestoneSetKind } from "../lib/milestone-set-kinds.server.ts";

type MilestoneSetTaker = "supplementaryCycles" | "offCycles";

export function withEffectiveMilestoneSets(
  db: Kysely<DB>,
  table: MilestoneSetTaker,
) {
  const column = (name: string) => sql.ref(`${table}.${name}`);
  const defaultFrequency =
    table === "supplementaryCycles"
      ? sql<SqlBool>`defaults.frequency = ${column("frequency")}`
      : sql<SqlBool>`defaults.frequency is null`;
  return db
    .selectFrom(table)
    .innerJoin("payGroups", (join) =>
      join.on(sql<SqlBool>`pay_groups.id = ${column("payGroupId")}`),
    )
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .leftJoin("milestoneSets as defaults", (join) =>
      join
        .on(defaultFrequency)
        .on("defaults.isDefault", "=", true)
        .on("defaults.kind", "=", legalEntityMilestoneSetKind),
    )
    .leftJoin("milestoneSets as effective", (join) =>
      join.on(
        sql<SqlBool>`effective.id = coalesce(${column("milestoneSetId")}, defaults.id)`,
      ),
    )
    .select([
      "effective.id as effectiveId",
      "effective.name as effectiveName",
      "effective.archived as effectiveArchived",
    ]);
}
