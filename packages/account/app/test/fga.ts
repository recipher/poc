import type { Grants } from "@poc/fga/testing";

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
 * The grants of an Account member of the Accounts `ids`, whatever their
 * roles: they may view each one, and the Account App, and nothing more.
 */
export function memberOf(...ids: string[]): Grants {
  return {
    "app:account": ["can_view"],
    ...Object.fromEntries(ids.map((id) => [`account:${id}`, ["can_view"]])),
  };
}
