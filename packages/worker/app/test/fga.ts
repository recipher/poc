import { type Grants, recordRelations } from "@poc/fga/testing";

import { workers } from "../../db/seed.ts";

const workerRelations = recordRelations.worker;

/**
 * The grants of the Owner of the Accounts `ids`, as the model gives them:
 * their Accounts, adding Workers to them, and every relation but viewing
 * on each Worker seeded on them, or named in `workerIds` (one added since).
 */
export function ownerOf(ids: string[], workerIds: string[] = []): Grants {
  const theirs = [
    ...workers.filter((worker) => ids.includes(worker.accountId ?? "")),
    ...workerIds.map((id) => ({ id })),
  ];
  return {
    "app:worker": ["can_view", "can_create"],
    ...Object.fromEntries(
      ids.map((id) => [
        `account:${id}`,
        ["can_view", "can_edit", "can_add_worker"],
      ]),
    ),
    ...Object.fromEntries(
      theirs.map(({ id }) => [`worker:${id}`, workerRelations]),
    ),
  };
}

/** The grants of the Worker `id` themselves, its Owner: viewing and editing it. */
export function workerSelf(id: string): Grants {
  return {
    "app:worker": ["can_view"],
    [`worker:${id}`]: ["can_view", "can_edit"],
  };
}

/** Everything any of `grants` gives, as for a User who is both. */
export function both(...grants: Grants[]): Grants {
  const merged: Record<string, string[]> = {};
  for (const each of grants) {
    for (const [object, relations] of Object.entries(each)) {
      merged[object] = [...new Set([...(merged[object] ?? []), ...relations])];
    }
  }
  return merged;
}
