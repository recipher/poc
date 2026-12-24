// When a Type began counting per Leave year for a Policy's stack or for a
// Worker (ADR 0073, amended): `makeCarryOvers` makes no Carry-over out of
// a Leave year that ended before that day.
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  countsPerLeaveYearIn,
  stackOf,
  type PolicyLayer,
  type StackWorker,
} from "../lib/effective-policy.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";

/** Key for a Policy layer's `(country, accountId, typeId)` slot. */
const layerKey = (
  country: string | null,
  accountId: string | null,
  typeId: string,
) => `${country ?? ""}:${accountId ?? ""}:${typeId}`;

/** Key for a Worker's `(workerId, typeId)` slot. */
const workerKey = (workerId: string, typeId: string) => `${workerId}:${typeId}`;

/** The latest date among `dates`, or `null` when none is set. */
const latestOf = (dates: (string | null | undefined)[]): string | null => {
  let latest: string | null = null;
  for (const date of dates) {
    if (date && (latest === null || date > latest)) latest = date;
  }
  return latest;
};

/**
 * Records that the Type with `typeId` began counting per Leave year in
 * the Policy with `policyId`'s stack on `since`.
 */
export async function recordPolicyCountingSince(
  trx: Transaction<DB>,
  policyId: string,
  typeId: string,
  since: string,
): Promise<void> {
  await trx
    .insertInto("policyTypeCountingSince")
    .values({ policyId, typeId, since })
    .onConflict((oc) =>
      oc.columns(["policyId", "typeId"]).doUpdateSet({ since }),
    )
    .execute();
}

/**
 * Records that the Type with `typeId` began counting per Leave year for
 * the Worker with `workerId` on `since` (after moving Country or Account,
 * or their Account changing Archived state).
 */
export async function recordWorkerCountingSince(
  trx: Transaction<DB>,
  workerId: string,
  typeId: string,
  since: string,
): Promise<void> {
  await trx
    .insertInto("workerTypeCountingSince")
    .values({ workerId, typeId, since })
    .onConflict((oc) =>
      oc.columns(["workerId", "typeId"]).doUpdateSet({ since }),
    )
    .execute();
}

/**
 * Records `since` for each Type that counts per Leave year under `after`
 * and did not under `before`, for every `(workerId, before, after)` pair
 * in `moves`.
 */
export async function recordWorkersStartedCounting(
  trx: Transaction<DB>,
  moves: readonly {
    workerId: string;
    before: StackWorker;
    after: StackWorker;
  }[],
  since: string,
): Promise<void> {
  if (moves.length === 0) return;
  const [policies, types] = await Promise.all([
    readPoliciesInUse(trx),
    trx
      .selectFrom("types")
      .select("id")
      .where("archived", "=", false)
      .execute(),
  ]);
  for (const { workerId, before, after } of moves) {
    const stackBefore = stackOf(policies, before);
    const stackAfter = stackOf(policies, after);
    for (const { id: typeId } of types) {
      if (
        !countsPerLeaveYearIn(stackBefore, typeId) &&
        countsPerLeaveYearIn(stackAfter, typeId)
      ) {
        await recordWorkerCountingSince(trx, workerId, typeId, since);
      }
    }
  }
}

/**
 * Reads every recorded Policy-layer, Worker-level and Type-restore date
 * and returns a lookup for when `typeId` began counting per Leave year
 * for `worker`, given the Policy layer `from` that resolved it.
 *
 * Checking layers from `from` downward means a Default edit does not
 * reset a Country that already counted the Type, while a Country or
 * Account clearing a withdrawal or non-counting override still stamps its
 * own date below `from`. Removed Policies stay included by `(country,
 * accountId)` so removing an empty Policy after clearing an override
 * cannot erase the date.
 */
export async function readCountingSince(db: Kysely<DB>) {
  const [policyRows, workerRows, restoredRows] = await Promise.all([
    db
      .selectFrom("policyTypeCountingSince")
      .innerJoin("policies", "policies.id", "policyTypeCountingSince.policyId")
      .select([
        "policies.country",
        "policies.accountId",
        "policyTypeCountingSince.typeId",
        "policyTypeCountingSince.since",
      ])
      .execute(),
    db
      .selectFrom("workerTypeCountingSince")
      .select(["workerId", "typeId", "since"])
      .execute(),
    db
      .selectFrom("types")
      .select(["id", "restoredOn"])
      .where("restoredOn", "is not", null)
      .execute(),
  ]);

  const byLayer = new Map<string, string>();
  for (const { country, accountId, typeId, since } of policyRows) {
    const key = layerKey(country, accountId, typeId);
    const existing = byLayer.get(key);
    if (!existing || since > existing) byLayer.set(key, since);
  }
  const byWorker = new Map(
    workerRows.map(({ workerId, typeId, since }) => [
      workerKey(workerId, typeId),
      since,
    ]),
  );
  const byType = new Map(
    restoredRows.map(({ id, restoredOn }) => [id, restoredOn!]),
  );

  return (
    worker: {
      id: string;
      country: string;
      accountId: string | null;
      accountArchived: boolean;
    },
    typeId: string,
    from: Pick<PolicyLayer, "country" | "accountId">,
  ): string | null => {
    const dates: (string | null | undefined)[] = [
      byWorker.get(workerKey(worker.id, typeId)),
      byType.get(typeId),
    ];
    if (from.country === null) {
      dates.push(byLayer.get(layerKey(null, null, typeId)));
      dates.push(byLayer.get(layerKey(worker.country, null, typeId)));
      if (worker.accountId !== null && !worker.accountArchived) {
        dates.push(
          byLayer.get(layerKey(worker.country, worker.accountId, typeId)),
        );
      }
    } else if (from.accountId === null) {
      dates.push(byLayer.get(layerKey(worker.country, null, typeId)));
      if (worker.accountId !== null && !worker.accountArchived) {
        dates.push(
          byLayer.get(layerKey(worker.country, worker.accountId, typeId)),
        );
      }
    } else {
      dates.push(
        byLayer.get(layerKey(worker.country, worker.accountId, typeId)),
      );
    }
    return latestOf(dates);
  };
}
