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
        [
          "can_view",
          "can_edit",
          "can_add_worker",
          "can_view_workers",
          "can_view_legal_entities",
        ],
      ]),
    ),
    ...Object.fromEntries(
      theirs.map(({ id }) => [`worker:${id}`, workerRelations]),
    ),
  };
}

/**
 * The grants of a Workforce manager of the Accounts `ids`, as the model
 * gives them (ADR 0062): the Worker App, viewing their Accounts and their
 * Workers, adding Workers to them, and every relation on each Worker seeded
 * on them but moving it to another Account. Not their Legal Entities.
 */
export function workforceManagerOf(ids: string[]): Grants {
  return {
    "app:worker": ["can_view", "can_create"],
    ...Object.fromEntries(
      ids.map((id) => [
        `account:${id}`,
        ["can_view", "can_add_worker", "can_view_workers"],
      ]),
    ),
    ...Object.fromEntries(
      workers
        .filter((worker) => ids.includes(worker.accountId ?? ""))
        .map(({ id }) => [
          `worker:${id}`,
          workerRelations.filter((each) => each !== "can_change_account"),
        ]),
    ),
  };
}

/**
 * The grants of the Worker `id` themselves, its Owner: viewing and editing
 * it, and `owner`, as the model gives them.
 */
export function workerSelf(id: string): Grants {
  return {
    "app:worker": ["can_view"],
    [`worker:${id}`]: ["owner", "can_view", "can_edit"],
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
