import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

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
  holidaysOf,
  readPoliciesInUse,
  type PolicyRow,
} from "./policies-in-use.server.ts";
import { countryOf } from "./policy-layers.server.ts";

/**
 * The Workers, Archived or not, whose Standard day changes when `policy`'s
 * is made `minutes`, read in `trx` before it's applied: those under it, by
 * Country, whose Effective Policy resolves to another, each with the ids
 * of the Types it counts in hours (`countsInHours`), whose Time off to
 * come a Recount counts again, unless an Arrival or an Occasion fixed
 * another unit for it.
 */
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

/** A Worker a Policy is a layer of, as a stack is resolved for them. */
export type WorkerUnderPolicy = StackWorker & { id: string; startDate: string };

/**
 * The Workers `policy` is a layer of, read on `db`: every one under the
 * Default, a Country's, a Region's, or those of an Account in use there; Archived ones
 * too, unless only those `inUse` are asked for.
 */
export const workersUnder = (
  db: Kysely<DB>,
  { country, region, accountId }: LayerAddress,
  { inUse = false } = {},
): Promise<WorkerUnderPolicy[]> =>
  db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.id",
      "workerCopies.country",
      "workerCopies.region",
      "workerCopies.accountId",
      "workerCopies.startDate",
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .$if(inUse, (qb) => qb.where("workerCopies.archived", "=", false))
    .$if(country !== null, (qb) =>
      qb.where("workerCopies.country", "=", country as Country),
    )
    .$if(region !== null, (qb) => qb.where("workerCopies.region", "=", region))
    .$if(accountId !== null, (qb) =>
      qb
        .where("workerCopies.accountId", "=", accountId)
        .where("accountCopies.archived", "=", false),
    )
    .execute();

/**
 * The ids of the Workers, Archived or not, whose Holidays switch between
 * Fixed and Floating when `policy`'s are made `set`, read in `trx` before
 * it's applied: those under it, by Country, whose Effective Policy
 * resolves differently with it (`holidaysFloatBy`).
 */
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
