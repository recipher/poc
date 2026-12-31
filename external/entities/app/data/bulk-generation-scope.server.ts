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

/**
 * The Pay groups a User may generate Schedules for: every open one of every
 * open Legal Entity, for Administrators only, which the routes hold. The one
 * rule for it, which the generate form and a Bulk generation both follow.
 */
export function generatablePayGroups(db: Kysely<DB>) {
  return db
    .selectFrom("payGroups")
    .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
    .where("legalEntities.archived", "=", false)
    .where("payGroups.archived", "=", false);
}

/** A Cycle a Bulk generation covers, and its first and last Pay periods' first days. */
export interface CoveredCycle {
  cycle: CycleKey;
  from: string;
  to: string;
}

/** What a User can start a Bulk generation for. */
export type StartableScope = Extract<
  BulkGenerationScope,
  { kind: "pay-group" }
>;

/**
 * The Cycles `scope` covers, read in `db`: each open Pay group's Regular
 * cycle, then its open Supplementary cycles as added, Pay groups in id
 * order, never an Off-cycle. Each has its schedulable Pay periods that start
 * in `months`, the current one counting as started this month, and one with
 * none isn't covered.
 */
export async function coveredCycles(
  db: Kysely<DB>,
  scope: StartableScope,
  months: Months,
): Promise<CoveredCycle[]> {
  const payGroups = await generatablePayGroups(db)
    .select(["payGroups.id", "payGroups.frequency", "payGroups.periodStart"])
    .where("payGroups.id", "=", scope.payGroupId)
    .orderBy("payGroups.id")
    .execute();
  if (payGroups.length === 0) return [];
  const supplementary = await db
    .selectFrom("supplementaryCycles")
    .select(["id", "payGroupId", "frequency", "periodStart"])
    .where(
      "payGroupId",
      "in",
      payGroups.map(({ id }) => id),
    )
    .where("archived", "=", false)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
  const today = todayInUtc();
  const lastDay = monthEnd(months.to);
  return payGroups
    .flatMap((payGroup) => [
      { cycle: regularCycleOf(payGroup.id), structure: payGroup },
      ...supplementary
        .filter(({ payGroupId }) => payGroupId === payGroup.id)
        .map((structure) => ({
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
