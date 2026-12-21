// The Workers the daily jobs go through (`TimeCarryOverJob`): those in
// use, not Archived, each with their Effective Policy today, read the one
// way. `remindCarryOvers` reads its Workers through their Carry-overs, so
// it takes only the columns and the Policies.
import { SYSTEM } from "@poc/db";
import type { ExpressionBuilder, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import { announcesNothing } from "./carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";

/**
 * What a Worker's Effective Policy and employment are read from, in a
 * query of `workerCopies` left-joined to `accountCopies`: their Account
 * counts as not Archived when they have none, or Time doesn't hold it.
 */
export const policyWorkerColumns = (
  eb: ExpressionBuilder<DB, "workerCopies" | "accountCopies">,
) =>
  [
    "workerCopies.country",
    "workerCopies.accountId",
    "workerCopies.startDate",
    "workerCopies.leavingDate",
    eb.fn
      .coalesce("accountCopies.archived", eb.val(false))
      .as("accountArchived"),
  ] as const;

/** A Worker, as their Effective Policy is resolved for them. */
export interface PolicyWorker {
  country: string;
  accountId: string | null;
  accountArchived: boolean;
}

/**
 * The Policies in use and every Type, read once from `db`: resolves to
 * each Worker's Effective Policy by them.
 */
export async function effectivePolicies(
  db: Kysely<DB>,
): Promise<(worker: PolicyWorker) => EffectivePolicy> {
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const [inUse, types] = await Promise.all([
    policies.policiesInUse(),
    policies.listTypes(),
  ]);
  return (worker) =>
    effectivePolicy({
      policies: inUse,
      types,
      worker,
      accountArchived: worker.accountArchived,
    });
}

/** A Worker in use, with their Effective Policy today. */
export interface WorkerWithPolicy extends PolicyWorker {
  id: string;
  name: string;
  startDate: string;
  leavingDate: string | null;
  policy: EffectivePolicy;
}

/**
 * The Workers in use on `today`, by id: none Archived, and none who has
 * left before it unless `left`, each with their Effective Policy.
 */
export async function workersWithPolicies(
  db: Kysely<DB>,
  today: string,
  { left = false }: { left?: boolean } = {},
): Promise<WorkerWithPolicy[]> {
  const [policyOf, rows] = await Promise.all([
    effectivePolicies(db),
    db
      .selectFrom("workerCopies")
      .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
      .select((eb) => [
        "workerCopies.id",
        "workerCopies.name",
        ...policyWorkerColumns(eb),
      ])
      .where("workerCopies.archived", "=", false)
      .$if(!left, (qb) =>
        qb.where((eb) =>
          eb.or([
            eb("workerCopies.leavingDate", "is", null),
            eb("workerCopies.leavingDate", ">=", today),
          ]),
        ),
      )
      .orderBy("workerCopies.id")
      .execute(),
  ]);
  return rows.map((row) => ({ ...row, policy: policyOf(row) }));
}
