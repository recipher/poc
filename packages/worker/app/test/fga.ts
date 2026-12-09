import { platform } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { type Grants, fakeAsker } from "@poc/fga/testing";
import type { RouterContextProvider } from "react-router";

import { workers } from "../../db/seed.ts";

/** Every relation the model gives on a Worker. */
const workerRelations = [
  "can_view",
  "can_edit",
  "can_change_email",
  "can_change_account",
  "can_archive",
];

/** Every relation the model gives on an Account. */
const accountRelations = [
  "can_view",
  "can_edit",
  "can_archive",
  "can_change_owner",
  "can_add_worker",
];

/**
 * An Administrator's grants, as the model gives them: `administrator` on the
 * platform, every relation on every Worker and every Account, added ones
 * included, and viewing Worker and creating Workers.
 */
export function administrator(): Grants {
  return new Proxy<Grants>(
    {
      [platform]: ["administrator"],
      "app:worker": ["can_view", "can_create"],
    },
    {
      get: (grants, object) =>
        typeof object !== "string"
          ? undefined
          : object.startsWith("worker:")
            ? workerRelations
            : object.startsWith("account:")
              ? accountRelations
              : grants[object],
    },
  );
}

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

/**
 * Puts on `context` a fake asker for a User with `grants` (an
 * Administrator's, unless given), as the root's middleware puts the real
 * one. `stale` is what FGA's lagging reads still grant (see `fakeAsker`).
 */
export function withFga(
  context: RouterContextProvider,
  grants: Grants = administrator(),
  { stale }: { stale?: Grants } = {},
): RouterContextProvider {
  context.set(fgaContext, fakeAsker(grants, { stale }));
  return context;
}
