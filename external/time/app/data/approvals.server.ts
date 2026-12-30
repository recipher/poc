/**
 * What Approvals shows: each Account and the Approval workflow it keeps
 * (ADR 0126). Nothing here is read on a request's behalf: that's
 * `readStepsToFollow`'s alone.
 */
import type { Viewable } from "@poc/fga";
import { type Kysely, sql } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { defaultSteps } from "../lib/approval-steps.ts";
import { readApprovalWorkflow } from "./approval-workflows.server.ts";

export type ApprovalsData = ReturnType<typeof createApprovalsData>;

/** Each route's `ApprovalsData`, which the root middleware sets for the request. */
export const approvalsDataContext = createContext<ApprovalsData>();

export function createApprovalsData(db: Kysely<DB>) {
  return {
    /**
     * The Accounts among `ids`, by name, the Archived last, each with how
     * many steps of its own it has: `null` on the default.
     */
    async listAccounts(ids: Viewable) {
      return db
        .selectFrom("accountCopies")
        .leftJoin(
          "approvalWorkflows",
          "approvalWorkflows.accountId",
          "accountCopies.id",
        )
        .select([
          "accountCopies.id",
          "accountCopies.name",
          "accountCopies.archived",
          sql<number | null>`jsonb_array_length(approval_workflows.steps)`.as(
            "ownSteps",
          ),
        ])
        .$if(ids !== "all", (qb) =>
          qb.where("accountCopies.id", "=", sql<string>`any(${ids}::text[])`),
        )
        .orderBy("accountCopies.archived")
        .orderBy("accountCopies.name")
        .orderBy("accountCopies.id")
        .execute();
    },

    /**
     * The Account with `id`, with the steps its Workers follow now, the
     * default's while it's Archived, and whether it keeps its own; or
     * `undefined` when the Copy doesn't hold it.
     */
    async findWorkflow(id: string) {
      const account = await db
        .selectFrom("accountCopies")
        .select(["id", "name", "archived"])
        .where("id", "=", id)
        .executeTakeFirst();
      if (!account) return undefined;
      const { steps, own } = await readApprovalWorkflow(db, id);
      return { account, steps: account.archived ? defaultSteps : steps, own };
    },
  };
}
