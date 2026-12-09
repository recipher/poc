import { platform } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { type Grants, fakeAsker } from "@poc/fga/testing";
import type { RouterContextProvider } from "react-router";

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
 * platform (so the list is unfiltered), every relation on every Account,
 * added ones included, and viewing and creating Accounts.
 */
export function administrator(): Grants {
  return new Proxy<Grants>(
    {
      [platform]: ["administrator"],
      "app:account": ["can_view", "can_create"],
    },
    {
      get: (grants, object) =>
        typeof object === "string" && object.startsWith("account:")
          ? accountRelations
          : grants[object as string],
    },
  );
}

/** The grants of the Owner of the Accounts `ids`, as the model gives them. */
export function ownerOf(...ids: string[]): Grants {
  return {
    "app:account": ["can_view"],
    ...Object.fromEntries(
      ids.map((id) => [
        `account:${id}`,
        ["can_view", "can_edit", "can_add_worker"],
      ]),
    ),
  };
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
