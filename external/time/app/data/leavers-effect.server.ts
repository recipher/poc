import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Balance } from "../lib/balances.ts";
import {
  type LayerAddress,
  resolveType,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import {
  type LeaversAffected,
  type LeaversEffect,
  wholeLastYearIn,
} from "../lib/leavers-effect.ts";
import { workersUnder } from "./affected-workers.server.ts";
import {
  changedPolicies,
  type PolicyChange,
  type PolicyOf,
} from "./changed-policies.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";

/** Each Worker's Policy by `policyOf`, giving leavers the whole last Leave year only as `givenOf`'s does. */
const givingAs =
  (policyOf: PolicyOf, givenOf: PolicyOf): PolicyOf =>
  (worker) => {
    const given = new Map(
      givenOf(worker).types.map(({ type, settings }) => [
        type.id,
        wholeLastYearIn(settings),
      ]),
    );
    const policy = policyOf(worker);
    return {
      ...policy,
      types: policy.types.map(({ settings, ...one }) => ({
        ...one,
        settings:
          settings.counting.per === "leaveYear"
            ? {
                ...settings,
                counting: {
                  ...settings.counting,
                  wholeLastYearFrom: given.get(one.type.id) ?? "off",
                },
              }
            : settings,
      })),
    };
  };

/**
 * Whose Entitlement `change`, made to the Policy at `layer`, in use or yet to
 * be added, would change by giving leavers the whole last Leave year or no
 * longer, for each Type it does so for: Archived Workers too, as those who have
 * left often are. A change to anything else alone, or that comes to the same
 * figure, as in a year a Carry-over closed, counts nobody.
 */
export async function leaversEffects(
  db: Kysely<DB>,
  layer: LayerAddress,
  change: PolicyChange,
  today: string,
): Promise<LeaversEffect[]> {
  const [{ before, after, beforeOf, afterOf }, workers] = await Promise.all([
    changedPolicies(db, layer, change),
    workersUnder(db, layer),
  ]);
  const typeIds = Object.keys(change.entries);
  const affected = workers.filter((worker) => {
    if (worker.leavingDate === null) return false;
    const [was, is] = [stackOf(before, worker), stackOf(after, worker)];
    return typeIds.some(
      (typeId) =>
        wholeLastYearIn(resolveType(was, typeId)?.settings) !==
        wholeLastYearIn(resolveType(is, typeId)?.settings),
    );
  });
  if (affected.length === 0) return [];

  const inLastYear = async (policyOf: PolicyOf) => {
    const figures = await leaveYearFigures(
      db,
      affected.map(({ id }) => id),
      {
        today,
        policies: { policyOf },
        years: ({ worker, leaveYears }) => [
          leaveYearHolding(leaveYears, worker.leavingDate!),
        ],
      },
    );
    return (workerId: string, typeId: string) =>
      figures
        .get(workerId)
        ?.years[0]?.balances.find(({ type }) => type.id === typeId);
  };
  // As it is and as it would be, and each with only what it gives leavers the
  // other's, to tell that from whatever else changes.
  const [was, is, wasGivingSo, isGivingSo] = await Promise.all([
    inLastYear(beforeOf),
    inLastYear(afterOf),
    inLastYear(givingAs(beforeOf, afterOf)),
    inLastYear(givingAs(afterOf, beforeOf)),
  ]);

  return typeIds.flatMap((typeId) => {
    const left: LeaversAffected = { workers: 0, adjusted: 0 };
    const toCome: LeaversAffected = { workers: 0, adjusted: 0 };
    for (const worker of affected) {
      const { id, leavingDate } = worker;
      const now = is(id, typeId);
      if (!now || sameEntitlement(was(id, typeId), now)) continue;
      // One turned off by earning it monthly gives nobody the whole year, so
      // that's told by what it gave before.
      const turnedOff =
        wholeLastYearIn(
          resolveType(stackOf(after, worker), typeId)?.settings,
        ) === undefined;
      if (
        turnedOff
          ? sameEntitlement(was(id, typeId), wasGivingSo(id, typeId))
          : sameEntitlement(now, isGivingSo(id, typeId))
      ) {
        continue;
      }
      const among = leavingDate! < today ? left : toCome;
      among.workers += 1;
      if (now.entitlement.adjustments) among.adjusted += 1;
    }
    return left.workers + toCome.workers > 0 ? [{ typeId, left, toCome }] : [];
  });
}

const sameEntitlement = (
  one: Balance | undefined,
  other: Balance | undefined,
) =>
  one?.entitlement.days === other?.entitlement.days &&
  one?.unit === other?.unit;
