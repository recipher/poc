import { SYSTEM } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ApprovalStep } from "../lib/approval-steps.ts";

/**
 * Gives the Account with `accountId` an Approval workflow of its own, or,
 * with no `steps`, puts it back on the default, for the requests made after:
 * as saving in Approvals does, with no check, History or Event.
 */
export async function setApprovalWorkflow(
  db: Kysely<DB>,
  accountId: string,
  steps: readonly ApprovalStep[] | null,
) {
  const stored = steps && JSON.stringify(steps);
  await db
    .insertInto("approvalWorkflows")
    .values({
      accountId,
      steps: stored,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .onConflict((oc) =>
      oc.column("accountId").doUpdateSet({
        steps: stored,
        version: sql<number>`approval_workflows.version + 1`,
      }),
    )
    .execute();
}
