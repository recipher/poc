// How many Workers' Leave years a Policy would move by starting them
// another way (ADR 0106), counted before it's saved and writing nothing.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type PolicyLayer,
  resolveLeaveYear,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearsMove, leaveYearsOf } from "../lib/leave-year.ts";
import type { LeaveYear } from "../lib/policies.ts";
import { workersUnder } from "./affected-workers.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import type { Policy } from "./policies-data.ts";
import { readClosedYears } from "./closed-years.server.ts";

/**
 * How many Workers in use have Leave years that move, from the one open
 * `today` on, if the Policy at `layer`, in use or yet to be added, starts
 * them as `leaveYear` says. Handing them back to the layers above is
 * starting them as those do.
 */
export async function leaveYearsMoving(
  db: Kysely<DB>,
  layer: Pick<Policy, "country" | "accountId">,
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
  const isLayer = ({ country, accountId }: typeof layer) =>
    country === layer.country && accountId === layer.accountId;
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
      leaveYearsOf({
        leaveYear: resolveLeaveYear(stackOf(inUse, worker)).leaveYear,
        startDate: worker.startDate,
        carryOvers: closed.get(worker.id) ?? [],
      });
    return leaveYearsMove(yearsBy(policies), yearsBy(after), today);
  }).length;
}
