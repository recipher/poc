/**
 * What waits for a User across Workers (ADR 0126): each request joined to
 * its current Approval step and the User's cached lists, by `passingOf`
 * alone. Team, Home and the Tools all count with it, so they agree.
 */
import type { User } from "@poc/auth/react-router.server";
import type { Asker } from "@poc/fga";
import { approverKinds } from "@poc/fga/approvers";

import type { OpenRequest } from "../data/open-requests.server.ts";
import type { TimeOffReads } from "../data/time-off-reads.server.ts";
import type { Sections, TimeData } from "../data/workers.server.ts";
import { type Deciding, decidingOf } from "./approval-steps.ts";

/** Whom the User manages the time of, whom they own, and whether as an Administrator (`policies`). */
export type ManagedSections = Pick<Sections, "managed" | "owned" | "policies">;

/** A request with what the User may do with its current step. */
export interface WaitingRequest extends OpenRequest {
  deciding: Deciding;
  /**
   * Whether Home counts it for the User as an HR team member: they could
   * decide it now as one, and its Worker is Unallocated or its step names the
   * HR team alone.
   */
  forHrTeam: boolean;
}

/** Whether it waits for the User: only what they could decide now, never an override. */
export const waitsForUser = ({ deciding }: Pick<WaitingRequest, "deciding">) =>
  deciding.passing.may === "pass";

/** What finds what waits for `user`: a Tool's context is one. */
export interface WaitingReads {
  asker: Asker;
  user: Pick<User, "id">;
  time: Pick<TimeData, "approverLists">;
  timeOff: Pick<TimeOffReads, "openRequests">;
}

/**
 * Every request of the Workers `managed`, by first day, each with what the
 * User may do with it. Their lists are cached for 5 minutes, so it's for
 * showing alone: a decision asks FGA afresh. `onHrTeam` says whether an HR
 * team of theirs covers anyone. Throws `FgaUnavailable` when FGA doesn't
 * answer and nothing is cached.
 */
export async function waitingAmong(
  { asker, user, time, timeOff }: WaitingReads,
  { managed, owned, policies: administrator }: ManagedSections,
): Promise<{ requests: WaitingRequest[]; onHrTeam: boolean }> {
  const [requests, lists] = await Promise.all([
    timeOff.openRequests(managed),
    time.approverLists(asker),
  ]);
  const waiting = requests.map((request) => {
    const { worker, approval } = request;
    const kinds = approverKinds.filter((kind) => lists[kind].has(worker.id));
    const deciding = decidingOf(
      approval,
      { own: owned.includes(worker.id), kinds, overrides: administrator },
      user.id,
    );
    return {
      ...request,
      deciding,
      forHrTeam:
        waitsForUser({ deciding }) &&
        kinds.includes("hr_team") &&
        (worker.accountId === null ||
          deciding.waitsFor.every((kind) => kind === "hr_team")),
    };
  });
  return { requests: waiting, onHrTeam: lists.hr_team.size > 0 };
}
