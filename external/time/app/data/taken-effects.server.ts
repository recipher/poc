import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type LayerAddress,
  type PolicyLayer,
  resolveType,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import {
  type TakenEffect,
  takingIn,
  waitsForNextYear,
} from "../lib/taken-effect.ts";
import { namesOf, workersUnder } from "./affected-workers.server.ts";
import {
  changedPolicies,
  type PolicyChange,
  type PolicyOf,
} from "./changed-policies.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";

const waitsIn = (
  policies: readonly PolicyLayer[],
  worker: StackWorker,
  typeId: string,
) =>
  waitsForNextYear(
    takingIn(resolveType(stackOf(policies, worker), typeId)?.settings),
  );

/**
 * Whose Balance in the Leave year holding `today` `change`, made to the Policy
 * at `layer`, in use or yet to be added, would change by when the leave can be
 * taken (ADR 0125), for each Type it does so for: only Workers in use, with leave
 * of that Leave year that waits for the next on one side of the change and not on
 * the other. A Type they had no Balance of, or no longer have, names nobody.
 */
export async function takenEffects(
  db: Kysely<DB>,
  layer: LayerAddress,
  change: PolicyChange,
  today: string,
): Promise<TakenEffect[]> {
  const [{ before, after, beforeOf, afterOf }, workers] = await Promise.all([
    changedPolicies(db, layer, change),
    workersUnder(db, layer, { inUse: true }),
  ]);
  const typeIds = Object.keys(change.entries);
  const affected = workers
    .filter((worker) =>
      typeIds.some(
        (typeId) =>
          waitsIn(before, worker, typeId) !== waitsIn(after, worker, typeId),
      ),
    )
    .map(({ id }) => id);
  if (affected.length === 0) return [];

  const thisYear = async (policyOf: PolicyOf) => {
    const figures = await leaveYearFigures(db, affected, {
      today,
      policies: { policyOf },
    });
    return (workerId: string, typeId: string) =>
      figures
        .get(workerId)
        ?.years[0]?.balances.find(({ type }) => type.id === typeId)
        ?.entitlement;
  };
  const [was, is] = await Promise.all([thisYear(beforeOf), thisYear(afterOf)]);

  const effects = await Promise.all(
    typeIds.map(async (typeId) => {
      const stops: string[] = [];
      const starts: string[] = [];
      for (const id of affected) {
        const [now, next] = [was(id, typeId), is(id, typeId)];
        // Only what can be used counts: what waits isn't in `days`.
        if (!now || !next || now.days === next.days) continue;
        if (!now.forNextYear && next.forNextYear) stops.push(id);
        if (now.forNextYear && !next.forNextYear) starts.push(id);
      }
      return {
        typeId,
        stops: await namesOf(db, stops),
        starts: await namesOf(db, starts),
      };
    }),
  );
  return effects.filter(
    ({ stops, starts }) => stops.length + starts.length > 0,
  );
}
