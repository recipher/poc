/**
 * Each Account's Approval workflow (ADR 0126): the steps its Workers'
 * requests for Leave pass, kept beside Policies and in none of their layers.
 */
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { type ApprovalStep, defaultSteps } from "../lib/approval-steps.ts";

export interface ApprovalWorkflow {
  /** Its own steps, or the default's. */
  steps: readonly ApprovalStep[];
  /** Whether they're its own. */
  own: boolean;
  /**
   * Which version of the record it is, for a save to say what it changes: 0
   * while the Account has never had its own.
   */
  version: number;
}

/**
 * The Approval workflow kept for the Account with `accountId`, which an
 * Archived one's Workers don't follow (`readStepsToFollow`).
 */
export async function readApprovalWorkflow(
  on: Kysely<DB>,
  accountId: string,
): Promise<ApprovalWorkflow> {
  const row = await on
    .selectFrom("approvalWorkflows")
    .select(["steps", "version"])
    .where("accountId", "=", accountId)
    .executeTakeFirst();
  return {
    steps: row?.steps ?? defaultSteps,
    own: row?.steps != null,
    version: row?.version ?? 0,
  };
}

/**
 * The steps a request the Worker with `workerId` makes or starts again now
 * is to pass: their Account's, or the default's while they're Unallocated
 * or it's Archived. Read on the write's own transaction, so what's stored is
 * what was in force.
 */
export async function readStepsToFollow(
  on: Kysely<DB>,
  workerId: string,
): Promise<readonly ApprovalStep[]> {
  const worker = await on
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select(["workerCopies.accountId", "accountCopies.archived"])
    .where("workerCopies.id", "=", workerId)
    .executeTakeFirst();
  return worker?.accountId && !worker.archived
    ? (await readApprovalWorkflow(on, worker.accountId)).steps
    : defaultSteps;
}
