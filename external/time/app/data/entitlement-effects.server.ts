import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { LayerAddress } from "../lib/effective-policy.ts";
import type { EntitlementEffects } from "../lib/entitlement-effects.ts";
import type { PolicyChange } from "./changed-policies.server.ts";
import { leaversEffects } from "./leavers-effect.server.ts";
import { takenEffects } from "./taken-effects.server.ts";

/** Whose Entitlements and Balances `change`, made to the Policy at `layer`, would change, writing nothing. */
export async function entitlementEffects(
  db: Kysely<DB>,
  layer: LayerAddress,
  change: PolicyChange,
  today: string,
): Promise<EntitlementEffects> {
  return {
    leavers: await leaversEffects(db, layer, change, today),
    taken: await takenEffects(db, layer, change, today),
  };
}
