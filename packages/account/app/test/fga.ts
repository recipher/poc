import { canViewLegalEntities } from "@poc/fga";
import type { Grants } from "@poc/fga/testing";

/** The grants of the Owner of the Accounts `ids`, as the model gives them. */
export function ownerOf(...ids: string[]): Grants {
  return {
    "app:account": ["can_view"],
    ...Object.fromEntries(
      ids.map((id) => [
        `account:${id}`,
        [
          "owner",
          "can_view",
          "can_edit",
          "can_add_worker",
          "can_view_workers",
          canViewLegalEntities,
        ],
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

/**
 * The grants of a Payroll manager of the Accounts `ids`: a member who may
 * also open each one's Legal Entities in Entities.
 */
export function payrollManagerOf(...ids: string[]): Grants {
  return {
    "app:account": ["can_view"],
    ...Object.fromEntries(
      ids.map((id) => [`account:${id}`, ["can_view", canViewLegalEntities]]),
    ),
  };
}

/**
 * The grants of a Workforce manager of the Accounts `ids`: a member who may
 * also see and add each one's Workers.
 */
export function workforceManagerOf(...ids: string[]): Grants {
  return {
    "app:account": ["can_view"],
    ...Object.fromEntries(
      ids.map((id) => [
        `account:${id}`,
        ["can_view", "can_add_worker", "can_view_workers"],
      ]),
    ),
  };
}

export function accountTeamMemberOf(...ids: string[]): Grants {
  return {
    "app:account": ["can_view", "account_team_member"],
    ...Object.fromEntries(
      ids.map((id) => [
        `account:${id}`,
        ["can_view", "can_edit", "can_manage_members", canViewLegalEntities],
      ]),
    ),
  };
}
