// Many Workers' Effective Policies, from the Policies in use and every Type
// read once.
import type { ExpressionBuilder, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import type { Type } from "../lib/policies.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { readTypes } from "./types-data.server.ts";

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
    "workerCopies.region",
    "workerCopies.accountId",
    "workerCopies.startDate",
    "workerCopies.serviceDate",
    "workerCopies.leavingDate",
    eb.fn
      .coalesce("accountCopies.archived", eb.val(false))
      .as("accountArchived"),
  ] as const;

/** A Worker, as their Effective Policy is resolved for them. */
export interface PolicyWorker {
  country: string;
  region: string | null;
  accountId: string | null;
  accountArchived: boolean;
}

/** Every Type, Archived or not, and each Worker's Effective Policy by them. */
export interface EffectivePolicies {
  types: Type[];
  policyOf: (worker: PolicyWorker) => EffectivePolicy;
}

/**
 * The Policies in use and every Type, read once from `db`: resolves to
 * the Types, and each Worker's Effective Policy by them.
 */
export async function effectivePolicies(
  db: Kysely<DB>,
): Promise<EffectivePolicies> {
  const [inUse, types] = await Promise.all([
    readPoliciesInUse(db),
    readTypes(db),
  ]);
  return {
    types,
    policyOf: (worker) =>
      effectivePolicy({
        policies: inUse,
        types,
        worker,
        accountArchived: worker.accountArchived,
      }),
  };
}
