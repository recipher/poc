import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  isAtLayer,
  type LayerAddress,
  type PolicyLayer,
  resolveLeaveYear,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearsMove } from "../lib/leave-year.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";
import { workersUnder } from "./affected-workers.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { leaveYearsBy, readClosedYears } from "./closed-years.server.ts";

export async function leaveYearsMoving(
  db: Kysely<DB>,
  layer: LayerAddress<Country | null>,
  leaveYear: LeaveYear,
  today: string,
): Promise<number> {
  const [policies, workers] = await Promise.all([
    readPoliciesInUse(db, layer.country ?? undefined),
    workersUnder(db, layer, { inUse: true }),
  ]);
  const closed = await readClosedYears(
    db,
    workers.map(({ id }) => id),
  );
  const isLayer = isAtLayer(layer);
  const changed: PolicyLayer = {
    id: "",
    entries: {},
    ...policies.find(isLayer),
    ...layer,
    leaveYear,
  };
  const after = [...policies.filter((policy) => !isLayer(policy)), changed];
  return workers.filter((worker) => {
    const yearsBy = (inUse: readonly PolicyLayer[]) =>
      leaveYearsBy(
        closed,
        worker,
        resolveLeaveYear(stackOf(inUse, worker)).leaveYear,
      );
    return leaveYearsMove(yearsBy(policies), yearsBy(after), today);
  }).length;
}
