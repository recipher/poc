// When a Type began counting per Leave year for a Policy's stack or for a
// Worker (ADR 0073, amended): `makeCarryOvers` makes no Carry-over out of
// a Leave year that ended before that day.
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  depthOf,
  isAccountsForCountry,
  isRegions,
  type LayerAddress,
  type PolicyLayer,
  resolveType,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import { workersUnder } from "./affected-workers.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";

/** Key for a Policy layer's `(country, region, accountId, typeId)` slot. */
const layerKey = (
  { country, region, accountId }: LayerAddress,
  typeId: string,
) => `${country ?? ""}:${region ?? ""}:${accountId ?? ""}:${typeId}`;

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
 *
 * An Account's for a whole Country does the same by itself for its Workers
 * in a Region whose Policy says of the Type too, one by one: what they had
 * before was that, not what the Account's own stack came to.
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
    policy: Pick<PolicyLayer, "id"> & LayerAddress;
    typeId: string;
    today: string;
  },
): Promise<void> {
  await recordStackStartedCounting(trx, {
    before,
    after,
    policy,
    typeId,
    today,
  });
  if (!isAccountsForCountry(policy)) return;
  const regions = new Set(
    after
      .filter(
        (layer) =>
          isRegions(layer) &&
          layer.country === policy.country &&
          layer.entries[typeId] !== undefined,
      )
      .map(({ region }) => region),
  );
  if (regions.size === 0) return;
  const workers = (await workersUnder(trx, policy)).filter(({ region }) =>
    regions.has(region),
  );
  const countingSinceOf = await readCountingSince(trx);
  await recordWorkersCountingSince(
    trx,
    workers.flatMap((worker) => {
      const since = startedCounting({
        countingSinceOf,
        typeId,
        since: today,
        before: { policies: before, worker },
        after: { policies: after, worker },
      });
      return since ? [{ workerId: worker.id, typeId, since }] : [];
    }),
  );
}

/** `recordPolicyStartedCounting` for `policy`'s own stack. */
async function recordStackStartedCounting(
  trx: Transaction<DB>,
  {
    before,
    after,
    policy,
    typeId,
    today,
  }: Parameters<typeof recordPolicyStartedCounting>[1],
): Promise<void> {
  const worker = {
    id: "",
    country: policy.country ?? "",
    region: policy.region,
    accountId: policy.accountId,
  };
  const since = startedCounting({
    countingSinceOf: await readCountingSince(trx),
    typeId,
    since: today,
    before: { policies: before, worker },
    after: { policies: after, worker },
  });
  if (since) await recordPolicyCountingSince(trx, policy.id, typeId, since);
}

/** A Worker, or where one would be, under some Policies in use. */
interface Placed {
  policies: readonly PolicyLayer[];
  worker: StackWorker & { id: string };
}

/**
 * The date to record that the Type with `typeId` began counting per Leave
 * year on, between `before` and `after`: `since` where it didn't before,
 * else the date it had before where what it has after is older or none, so
 * that it isn't dropped. Nothing where it doesn't count after, or has the
 * right date already.
 */
function startedCounting({
  countingSinceOf,
  typeId,
  since,
  before,
  after,
}: {
  countingSinceOf: Awaited<ReturnType<typeof readCountingSince>>;
  typeId: string;
  since: string;
  before: Placed;
  after: Placed;
}): string | undefined {
  const [was, is] = [before, after].map(({ policies, worker }) =>
    resolveType(stackOf(policies, worker), typeId),
  );
  if (!isLeaveYear(is)) return undefined;
  if (!isLeaveYear(was)) return since;
  const sinceOf = ({ worker }: Placed, from: LayerAddress) =>
    countingSinceOf(
      { ...worker, accountArchived: worker.accountArchived ?? false },
      typeId,
      from,
    );
  const beforeSince = sinceOf(before, was.from);
  const afterSince = sinceOf(after, is.from);
  return beforeSince !== null &&
    (afterSince === null || beforeSince > afterSince)
    ? beforeSince
    : undefined;
}

/** When a Type began counting per Leave year for one Worker. */
interface WorkerCountingSince {
  workerId: string;
  typeId: string;
  since: string;
}

/**
 * Records each of `began`, for Workers who moved Country, Region or Account,
 * whose Account changed Archived state, or whose Account's Policy hides a
 * Region's. Always by Worker, then Type, so that no two writes of the same
 * Workers' wait for each other.
 */
async function recordWorkersCountingSince(
  trx: Transaction<DB>,
  began: readonly WorkerCountingSince[],
): Promise<void> {
  const keyOf = ({ workerId, typeId }: WorkerCountingSince) =>
    `${workerId} ${typeId}`;
  const inOrder = [...began].sort((a, b) => (keyOf(a) < keyOf(b) ? -1 : 1));
  for (const { since, ...of } of inOrder) {
    await trx
      .insertInto("workerTypeCountingSince")
      .values({ ...of, since })
      .onConflict((oc) =>
        oc.columns(["workerId", "typeId"]).doUpdateSet({ since }),
      )
      .execute();
  }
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
  await recordWorkersCountingSince(
    trx,
    moves.flatMap(({ workerId, before, after }) =>
      types.flatMap(({ id: typeId }) => {
        const started = startedCounting({
          countingSinceOf,
          typeId,
          since,
          before: { policies, worker: { ...before, id: workerId } },
          after: { policies, worker: { ...after, id: workerId } },
        });
        return started ? [{ workerId, typeId, since: started }] : [];
      }),
    ),
  );
}

/**
 * Reads every recorded Policy-layer, Worker-level and Type-restore date
 * and returns a lookup for when `typeId` began counting per Leave year
 * for `worker`, given the Policy layer `from` that resolved it.
 *
 * Checking layers from `from` downward means a Default edit does not
 * reset a Country that already counted the Type, while a Country, Region or
 * Account clearing a withdrawal or non-counting override still stamps its
 * own date below `from`. Removed Policies stay included by where they
 * are, so removing an empty Policy after clearing an override
 * cannot erase the date.
 */
export async function readCountingSince(db: Kysely<DB>) {
  const [policyRows, workerRows, restoredRows] = await Promise.all([
    db
      .selectFrom("policyTypeCountingSince")
      .innerJoin("policies", "policies.id", "policyTypeCountingSince.policyId")
      .select([
        "policies.country",
        "policies.region",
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
  for (const { typeId, since, ...layer } of policyRows) {
    const key = layerKey(layer, typeId);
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
    worker: Required<StackWorker> & { id: string },
    typeId: string,
    from: LayerAddress,
  ): string | null => {
    const accounts =
      worker.accountId === null || worker.accountArchived
        ? []
        : [worker.accountId];
    const regions = worker.region === null ? [] : [worker.region];
    const layers: LayerAddress[] = [
      { country: null, region: null, accountId: null },
      ...[null, ...accounts].flatMap((accountId) =>
        [null, ...regions].map((region) => ({
          country: worker.country,
          region,
          accountId,
        })),
      ),
    ];
    const dates = [
      byWorker.get(workerKey(worker.id, typeId)),
      byType.get(typeId),
      ...layers
        .filter((layer) => depthOf(layer) >= depthOf(from))
        .map((layer) => byLayer.get(layerKey(layer, typeId))),
    ];
    return latestOf(dates);
  };
}
