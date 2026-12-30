import type { Grants } from "@poc/fga/testing";
import { expect } from "vitest";

import { ownerGrants, type toolFixtures, type Worker } from "./tool-fixtures";

export const approverGrants = (worker: Worker): Grants => ({
  [`worker:${worker.id}`]: [
    "can_view",
    "can_manage_time",
    "can_decide_time",
    "can_approve_as_workforce_manager",
  ],
});

/**
 * Who a test of the pages leave for an Occasion shows on renders them as,
 * from `team`, on `today` unless given: a Worker's owner, or their Approver.
 */
export const pagesOf = (
  team: Pick<
    Awaited<ReturnType<typeof toolFixtures>>,
    "policies" | "approver" | "timeOffOf"
  >,
  today: string,
) => ({
  asOwner: (worker: Worker, on = today) => ({
    email: worker.email,
    grants: ownerGrants(worker),
    policies: team.policies,
    timeOff: team.timeOffOf(worker),
    today: on,
  }),
  asApprover: (worker: Worker, on = today) => ({
    email: "approver@example.com",
    grants: approverGrants(worker),
    policies: team.policies,
    timeOff: team.approver,
    today: on,
  }),
});

/** Fails if the page says "Occasion" or "Case", which are Policies' words alone. */
export const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcases?\b|occasion/i);
