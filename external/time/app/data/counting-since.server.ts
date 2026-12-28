// When a Type began counting per Leave year for a Policy's stack or for a
// Worker (ADR 0073, amended): `makeCarryOvers` makes no Carry-over out of
// a Leave year that ended before that day.
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  resolveType,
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

/** Whether a resolved Type counts per Leave year. */
const isLeaveYear = (
  resolved: ReturnType<typeof resolveType<PolicyLayer>>,
): resolved is NonNullable<typeof resolved> =>
  resolved?.settings.counting.per === "leaveYear";

/**
 * Records that the Type with `typeId` began counting per Leave year in
 * the Policy with `policyId`'s stack on `since`.
 */
async function recordPolicyCountingSince(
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
 * Records `today` when editing or clearing `typeId` on `policy` causes
 * `policy`'s stack to begin counting `typeId` per Leave year, or carries
 * forward an upper layer's `since` date when `policy` adds a per-Leave-year
 * override below a layer that recently started counting it.
 */
export async function recordPolicyStartedCounting(
  trx: Transaction<DB>,
  {
    before,
    after,
    policy,
    typeId,
    today,
  }: {
    before: readonly PolicyLayer[];
    after: readonly PolicyLayer[];
    policy: Pick<PolicyLayer, "id" | "country" | "accountId">;
    typeId: string;
    today: string;
  },
): Promise<void> {
  const placed = {
    country: policy.country ?? "",
    accountId: policy.accountId,
  };
  const resolvedAfter = resolveType(stackOf(after, placed), typeId);
  if (!isLeaveYear(resolvedAfter)) return;

  const resolvedBefore = resolveType(stackOf(before, placed), typeId);
  if (!isLeaveYear(resolvedBefore)) {
    await recordPolicyCountingSince(trx, policy.id, typeId, today);
    return;
  }

  // Already counting per Leave year before the edit: carry forward any
  // newer `since` date from the resolving layer before the edit so a lower
  // layer's override does not drop an upper layer's date.
  const countingSinceOf = await readCountingSince(trx);
  const probe = { id: "", ...placed, accountArchived: false };
  const beforeSince = countingSinceOf(probe, typeId, resolvedBefore.from);
  const afterSince = countingSinceOf(probe, typeId, resolvedAfter.from);
  if (
    beforeSince !== null &&
    (afterSince === null || beforeSince > afterSince)
  ) {
    await recordPolicyCountingSince(trx, policy.id, typeId, beforeSince);
  }
}

/**
 * Records that the Type with `typeId` began counting per Leave year for
 * the Worker with `workerId` on `since` (after moving Country or Account,
 * or their Account changing Archived state).
 */
async function recordWorkerCountingSince(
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
 * and did not under `before`, or carries forward a newer `since` date
 * from `before` so moving from a recently-started Policy to a pre-existing
 * counting Policy does not drop it.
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
  const [policies, types, countingSinceOf] = await Promise.all([
    readPoliciesInUse(trx),
    trx
      .selectFrom("types")
      .select("id")
      .where("archived", "=", false)
      .execute(),
    readCountingSince(trx),
  ]);
  for (const { workerId, before, after } of moves) {
    const stackBefore = stackOf(policies, before);
    const stackAfter = stackOf(policies, after);
    const workerBefore = {
      id: workerId,
      country: before.country,
      accountId: before.accountId,
      accountArchived: before.accountArchived ?? false,
    };
    const workerAfter = {
      id: workerId,
      country: after.country,
      accountId: after.accountId,
      accountArchived: after.accountArchived ?? false,
    };
    for (const { id: typeId } of types) {
      const resolvedAfter = resolveType(stackAfter, typeId);
      if (!isLeaveYear(resolvedAfter)) continue;
      const resolvedBefore = resolveType(stackBefore, typeId);
      if (!isLeaveYear(resolvedBefore)) {
        await recordWorkerCountingSince(trx, workerId, typeId, since);
        continue;
      }
      const beforeSince = countingSinceOf(
        workerBefore,
        typeId,
        resolvedBefore.from,
      );
      const afterSince = countingSinceOf(
        workerAfter,
        typeId,
        resolvedAfter.from,
      );
      if (
        beforeSince !== null &&
        (afterSince === null || beforeSince > afterSince)
      ) {
        await recordWorkerCountingSince(trx, workerId, typeId, beforeSince);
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
      .where("policies.region", "is", null)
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
    }
    if (from.accountId === null) {
      dates.push(byLayer.get(layerKey(worker.country, null, typeId)));
    }
    if (worker.accountId !== null && !worker.accountArchived) {
      dates.push(
        byLayer.get(layerKey(worker.country, worker.accountId, typeId)),
      );
    }
    return latestOf(dates);
  };
}
