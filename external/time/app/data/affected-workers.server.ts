import { type Kysely, sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  holidaysFloatBy,
  type LayerAddress,
  resolveStandardDay,
  resolveType,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import { countsInHours } from "../lib/policies.ts";
import {
  policyWorkerColumns,
  reachedFrom,
} from "./effective-policies.server.ts";
import {
  holidaysOf,
  readPoliciesInUse,
  type PolicyRow,
} from "./policies-in-use.server.ts";
import { countryOf } from "./policy-layers.server.ts";

export async function workersWhoseStandardDayChanges(
  trx: Transaction<DB>,
  policy: PolicyRow,
  minutes: number | null,
): Promise<{ id: string; hourlyTypeIds: string[] }[]> {
  const before = await readPoliciesInUse(trx, countryOf(policy));
  const after = before.map((row) =>
    row.id === policy.id ? { ...row, standardDay: minutes } : row,
  );
  const workers = await workersUnder(trx, policy);
  return workers.flatMap((worker) => {
    const stack = stackOf(after, worker);
    if (
      resolveStandardDay(stackOf(before, worker)).minutes ===
      resolveStandardDay(stack).minutes
    ) {
      return [];
    }
    const hourlyTypeIds = [
      ...new Set(stack.flatMap(({ entries }) => Object.keys(entries))),
    ].filter((typeId) => {
      const resolved = resolveType(stack, typeId);
      return resolved !== undefined && countsInHours(resolved.settings);
    });
    return [{ id: worker.id, hourlyTypeIds }];
  });
}

export type WorkerUnderPolicy = StackWorker & {
  id: string;
  startDate: string;
  leavingDate: string | null;
};

export const workersUnder = (
  db: Kysely<DB>,
  layer: LayerAddress,
  { inUse = false } = {},
): Promise<WorkerUnderPolicy[]> =>
  db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => ["workerCopies.id", ...policyWorkerColumns(eb)])
    .$if(inUse, (qb) => qb.where("workerCopies.archived", "=", false))
    .where(reachedFrom(layer))
    .execute();

export async function workersSwitched(
  trx: Transaction<DB>,
  policy: PolicyRow,
  set: Pick<PolicyRow, "holidays" | "holidaysTypeId">,
): Promise<string[]> {
  const before = await readPoliciesInUse(trx, countryOf(policy));
  const after = before.map((row) =>
    row.id === policy.id ? { ...row, holidays: holidaysOf(set) } : row,
  );
  const workers = await workersUnder(trx, policy);
  return workers
    .filter(
      (worker) =>
        holidaysFloatBy(before, worker) !== holidaysFloatBy(after, worker),
    )
    .map(({ id }) => id);
}

/** The names of the Workers with `ids`, in order. */
export async function namesOf(on: Kysely<DB>, ids: readonly string[]) {
  const rows = await on
    .selectFrom("workerCopies")
    .select("name")
    .where("id", "=", sql<string>`any(${[...ids]}::text[])`)
    .execute();
  return rows.map(({ name }) => name).sort((a, b) => a.localeCompare(b));
}
