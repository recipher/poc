import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  effectivePolicy,
  isAtLayer,
  type LayerAddress,
  type PolicyLayer,
} from "../lib/effective-policy.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import type { PolicyEntry } from "../lib/policies.ts";
import type { EffectivePolicies } from "./effective-policies.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { readTypes } from "./types-data.server.ts";

/** What a Policy would say of each Type with an id in `entries`, nothing to hand it back. */
export interface PolicyChange {
  entries: Readonly<Record<string, PolicyEntry | undefined>>;
  leaveYear?: LeaveYear | null;
}

export type PolicyOf = EffectivePolicies["policyOf"];

/**
 * The Policies in use before and after a change made to the one at `layer`, in
 * use or yet to be added, and whose Policy each comes to: writing nothing.
 */
export async function changedPolicies(
  db: Kysely<DB>,
  layer: LayerAddress,
  { entries, leaveYear }: PolicyChange,
) {
  const [before, types] = await Promise.all([
    readPoliciesInUse(db),
    readTypes(db),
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
  const policyBy =
    (policies: readonly PolicyLayer[]): PolicyOf =>
    (worker) =>
      effectivePolicy({
        policies,
        types,
        worker,
        accountArchived: worker.accountArchived,
      });
  return {
    before,
    after,
    beforeOf: policyBy(before),
    afterOf: policyBy(after),
  };
}
