import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { Balance } from "../lib/balances.ts";
import {
  effectivePolicy,
  isAtLayer,
  type LayerAddress,
  type PolicyLayer,
  resolveType,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import {
  type LeaversAffected,
  type LeaversEffect,
  wholeLastYearIn,
} from "../lib/leavers-effect.ts";
import type { PolicyEntry } from "../lib/policies.ts";
import { workersUnder } from "./affected-workers.server.ts";
import type { EffectivePolicies } from "./effective-policies.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { readTypes } from "./types-data.server.ts";

/** What a Policy would say of each Type with an id in `entries`, nothing to hand it back. */
export interface LeaversChange {
  entries: Readonly<Record<string, PolicyEntry | undefined>>;
  leaveYear?: LeaveYear | null;
}

type PolicyOf = EffectivePolicies["policyOf"];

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
  { entries, leaveYear }: LeaversChange,
  today: string,
): Promise<LeaversEffect[]> {
  const [before, types, workers] = await Promise.all([
    readPoliciesInUse(db),
    readTypes(db),
    workersUnder(db, layer),
  ]);
  const isLayer = isAtLayer(layer);
  const standing = before.find(isLayer);
  const changed: PolicyLayer = {
    id: "",
    ...standing,
    ...layer,
    entries: Object.fromEntries(
      Object.entries({ ...standing?.entries, ...entries }).filter(
        (entry): entry is [string, PolicyEntry] => entry[1] !== undefined,
      ),
    ),
    leaveYear: leaveYear ?? standing?.leaveYear ?? null,
  };
  const after: PolicyLayer[] = [
    ...before.filter((policy) => !isLayer(policy)),
    changed,
  ];

  const typeIds = Object.keys(entries);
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

  const policyBy =
    (policies: readonly PolicyLayer[]): PolicyOf =>
    (worker) =>
      effectivePolicy({
        policies,
        types,
        worker,
        accountArchived: worker.accountArchived,
      });
  const [beforeOf, afterOf] = [policyBy(before), policyBy(after)];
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
      if (!now || alike(was(id, typeId), now)) continue;
      // One turned off by earning it monthly gives nobody the whole year, so
      // that's told by what it gave before.
      const turnedOff =
        wholeLastYearIn(
          resolveType(stackOf(after, worker), typeId)?.settings,
        ) === undefined;
      if (
        turnedOff
          ? alike(was(id, typeId), wasGivingSo(id, typeId))
          : alike(now, isGivingSo(id, typeId))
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

/** Whether two Balances' Entitlements are the same. */
const alike = (one: Balance | undefined, other: Balance | undefined) =>
  one?.entitlement.days === other?.entitlement.days &&
  one?.unit === other?.unit;
