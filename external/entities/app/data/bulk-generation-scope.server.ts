// Which Cycles a Bulk generation covers: the open Cycles of the Pay groups a
// User may generate for, over the Pay periods that start in its months.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  BulkGenerationScope,
  Months,
} from "../lib/schedules/bulk-generations.ts";
import { monthEnd } from "../lib/schedules/days.ts";
import {
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods.ts";
import {
  regularCycleOf,
  supplementaryCycleKeyOf,
  type CycleKey,
} from "../lib/schedules/schedule-keys.ts";
import type { ManagedTeams } from "./legal-entity-access.server.ts";
import { legalEntityManagedBy } from "./operations-teams.server.ts";

/**
 * The Pay groups a User may generate Schedules for: every open one of every
 * open Legal Entity they manage, as `teams` says (ADR 0127). The one rule for
 * it, which the generate form and a Bulk generation both follow.
 */
export function generatablePayGroups(db: Kysely<DB>, teams: ManagedTeams) {
  return db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .where(legalEntityManagedBy(teams))
    .where("legalEntities.archived", "=", false)
    .where("payGroups.archived", "=", false);
}

/** A Cycle a Bulk generation covers, and its first and last Pay periods' first days. */
export interface CoveredCycle {
  cycle: CycleKey;
  from: string;
  to: string;
}

/** The open Pay groups in `scope` that whoever manages `teams`' may generate for. */
function payGroupsIn(
  db: Kysely<DB>,
  scope: BulkGenerationScope,
  teams: ManagedTeams,
) {
  const all = generatablePayGroups(db, teams);
  switch (scope.kind) {
    case "all-legal-entities":
      return all;
    case "legal-entity":
      return all.where("legalEntities.id", "=", scope.legalEntityId);
    case "pay-group":
      return all.where("payGroups.id", "=", scope.payGroupId);
  }
}

/**
 * The Cycles `scope` covers for whoever manages `teams`', read in `db`: each
 * open Pay group's Regular cycle, then its open Supplementary cycles as
 * added, Pay groups in id order, never an Off-cycle. Each has its schedulable Pay periods that start
 * in `months`, the current one counting as started this month, and one with
 * none isn't covered.
 */
export async function coveredCycles(
  db: Kysely<DB>,
  scope: BulkGenerationScope,
  months: Months,
  teams: ManagedTeams,
): Promise<CoveredCycle[]> {
  const payGroups = await payGroupsIn(db, scope, teams)
    .select(["payGroups.id", "payGroups.frequency", "payGroups.periodStart"])
    .orderBy("payGroups.id")
    .execute();
  const supplementary = await payGroupsIn(db, scope, teams)
    .innerJoin(
      "supplementaryCycles",
      "supplementaryCycles.payGroupId",
      "payGroups.id",
    )
    .select([
      "supplementaryCycles.id",
      "supplementaryCycles.payGroupId",
      "supplementaryCycles.frequency",
      "supplementaryCycles.periodStart",
    ])
    .where("supplementaryCycles.archived", "=", false)
    .orderBy("supplementaryCycles.createdAt")
    .orderBy("supplementaryCycles.id")
    .execute();
  const supplementaryOf = new Map<string, typeof supplementary>();
  for (const structure of supplementary) {
    const { payGroupId } = structure;
    supplementaryOf.set(payGroupId, [
      ...(supplementaryOf.get(payGroupId) ?? []),
      structure,
    ]);
  }
  const today = todayInUtc();
  const lastDay = monthEnd(months.to);
  return payGroups
    .flatMap((payGroup) => [
      { cycle: regularCycleOf(payGroup.id), structure: payGroup },
      ...(supplementaryOf.get(payGroup.id) ?? []).map((structure) => ({
        cycle: supplementaryCycleKeyOf(payGroup.id, structure.id),
        structure,
      })),
    ])
    .flatMap(({ cycle, structure }): CoveredCycle[] => {
      const periods = schedulablePayPeriods(structure, today).filter(
        ({ first }) => {
          const starts = first < today ? today : first;
          return starts >= months.from && starts <= lastDay;
        },
      );
      return periods.length === 0
        ? []
        : [{ cycle, from: periods[0]!.first, to: periods.at(-1)!.first }];
    });
}
