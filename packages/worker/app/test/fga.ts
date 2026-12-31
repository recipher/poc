import { type Grants, recordRelations } from "@poc/fga/testing";

import { workers } from "../../db/seed.ts";

/** All an Administrator holds on a Worker but their override (ADR 0126). */
const workerRelations = recordRelations.worker.filter(
  (each) => each !== "can_override_approval",
);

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

/** Grants of a Workforce manager of `ids` (ADR 0062): no Legal Entities. */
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
 * Grants of a member of HR teams covering the seeded Workers of `countries`,
 * and those with `workerIds` (ADR 0123): nothing on an Account.
 */
export function hrTeamMemberOf(
  countries: string[],
  workerIds: string[] = [],
): Grants {
  return {
    "app:worker": ["can_view", "hr_team_member"],
    ...Object.fromEntries(
      [
        ...workers.filter((worker) => countries.includes(worker.country)),
        ...workerIds.map((id) => ({ id })),
      ].map(({ id }) => [
        `worker:${id}`,
        workerRelations.filter((each) => each !== "can_change_account"),
      ]),
    ),
  };
}

export function workerSelf(id: string): Grants {
  return {
    "app:worker": ["can_view"],
    [`worker:${id}`]: ["owner", "can_view", "can_edit"],
  };
}

export function both(...grants: Grants[]): Grants {
  const merged: Record<string, string[]> = {};
  for (const each of grants) {
    for (const [object, relations] of Object.entries(each)) {
      merged[object] = [...new Set([...(merged[object] ?? []), ...relations])];
    }
  }
  return merged;
}
