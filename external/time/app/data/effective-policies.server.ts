// Many Workers' Effective Policies, from the Policies in use and every Type
// read once.
import type { Country } from "@poc/ui/lib/countries";
import {
  type Expression,
  type ExpressionBuilder,
  type Kysely,
  type Nullable,
  sql,
  type SqlBool,
} from "kysely";

import type { DB } from "../../db/types.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
  type LayerAddress,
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

/** A layer given by value, or each part of it by a query's column. */
type LayerInQuery = {
  [Part in keyof LayerAddress]: string | null | Expression<string | null>;
};

/**
 * Picks the Workers a Policy at a layer reaches, Archived or not, for a
 * `where` of `workerCopies` left-joined to `accountCopies`: `stackOf`, asked
 * of a layer. An Account's reaches none while its Account is Archived, or
 * Time doesn't hold it.
 */
export const reachedFrom =
  ({ country, region, accountId }: LayerInQuery) =>
  (
    eb: ExpressionBuilder<
      DB & { accountCopies: Nullable<DB["accountCopies"]> },
      "workerCopies" | "accountCopies"
    >,
  ) => {
    /** `held` where the layer is for one `part`, and anyone where it's for all. */
    const where = (
      part: LayerInQuery["country"],
      held: (value: Expression<string>) => Expression<SqlBool>,
    ) => {
      if (part === null) return eb.lit(true);
      if (typeof part === "string") return held(sql<string>`${part}`);
      return eb.or([eb(part, "is", null), held(part as Expression<string>)]);
    };
    return eb.and([
      where(country, (its) =>
        eb("workerCopies.country", "=", its as Expression<Country>),
      ),
      where(region, (its) => eb("workerCopies.region", "=", its)),
      where(accountId, (its) =>
        eb.and([
          eb("workerCopies.accountId", "=", its),
          eb("accountCopies.archived", "=", false),
        ]),
      ),
    ]);
  };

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
