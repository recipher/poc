/**
 * What Approvals shows and saves: each Account and the Approval workflow it
 * keeps (ADR 0126). Nothing here is read on a request's behalf: that's
 * `readStepsToFollow`'s alone. Nor does a save touch any request: each keeps
 * its own copy of the steps.
 */
import { isDeepStrictEqual } from "node:util";

import { type Author, newId } from "@poc/db";
import {
  approvalWorkflowChangedDetailType,
  type ApprovalWorkflowChangedEvent,
  type TimeEvent,
  timeSource,
} from "@poc/events";
import {
  addToOutbox,
  type Publisher,
  writeThenDrain,
} from "@poc/events/server";
import type { Viewable } from "@poc/fga";
import { addChange, readHistory } from "@poc/history";
import { type Kysely, sql, type Transaction } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import { type ApprovalStep, defaultSteps } from "../lib/approval-steps.ts";
import {
  maySaveSteps,
  type ApprovalWorkflowChange,
} from "../lib/approval-workflow.ts";
import { sectionPaths } from "../lib/sections.ts";
import { readApprovalWorkflow } from "./approval-workflows.server.ts";

const historyRecord = "approval-workflow";

export type SaveWorkflowResult =
  | { ok: true }
  | {
      ok: false;
      failure:
        | "notFound"
        | "archived"
        /** Someone else saved since the `version` it was given. */
        | "changed"
        /** The editor lets nobody send such steps. */
        | "invalid";
    };

export type ApprovalsData = ReturnType<typeof createApprovalsData>;

/** Each route's `ApprovalsData`, which the root middleware sets for the request. */
export const approvalsDataContext = createContext<ApprovalsData>();

export function createApprovalsData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
) {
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
     * default's while it's Archived, whether it keeps its own, and the
     * `version` a save says it changes; or `undefined` when the Copy doesn't
     * hold it.
     */
    async findWorkflow(id: string) {
      const account = await db
        .selectFrom("accountCopies")
        .select(["id", "name", "archived"])
        .where("id", "=", id)
        .executeTakeFirst();
      if (!account) return undefined;
      const { steps, own, version } = await readApprovalWorkflow(db, id);
      return {
        account,
        steps: account.archived ? defaultSteps : steps,
        own,
        version,
      };
    },

    /** Every change to the Account's Approval workflow, newest first. */
    async workflowChanges(
      accountId: string,
    ): Promise<ApprovalWorkflowChange[]> {
      const { changes } = await readHistory(db, {
        record: historyRecord,
        id: accountId,
        size: 100,
      });
      return changes.map(({ id, by, at, before, after }) => {
        const steps = after.steps as ApprovalWorkflowChange["steps"];
        return {
          id,
          by: by.name,
          on: at.toISOString().slice(0, 10),
          did: !steps ? "wentBack" : before?.steps ? "changed" : "setUp",
          steps,
        };
      });
    },

    /**
     * Gives the Account `steps` of its own, or with `null` puts it back on
     * the default, for the requests made or started again from now on.
     * `version` is the one the User changed. The Account's row is locked
     * first, so that of two saves at once one is refused, and none lands on
     * an Account just Archived.
     */
    async saveWorkflow({
      accountId,
      steps,
      version,
    }: {
      accountId: string;
      steps: readonly ApprovalStep[] | null;
      version: number;
    }): Promise<SaveWorkflowResult> {
      return writeThenDrain(db, publisher, async (trx) => {
        const account = await trx
          .selectFrom("accountCopies")
          .select(["name", "archived"])
          .where("id", "=", accountId)
          .forUpdate()
          .executeTakeFirst();
        if (!account) return { ok: false, failure: "notFound" };
        if (account.archived) return { ok: false, failure: "archived" };
        const kept = await readApprovalWorkflow(trx, accountId);
        if (kept.version !== version) return { ok: false, failure: "changed" };
        if (steps && !(maySaveSteps(steps) && (await typesExist(trx, steps)))) {
          return { ok: false, failure: "invalid" };
        }
        const before = kept.own ? kept.steps : null;
        if (isDeepStrictEqual(before, steps)) return { ok: true };

        const stored = steps && JSON.stringify(steps);
        const row = await trx
          .insertInto("approvalWorkflows")
          .values({
            accountId,
            steps: stored,
            createdBy: author,
            updatedBy: author,
          })
          .onConflict((oc) =>
            oc.column("accountId").doUpdateSet({
              steps: stored,
              updatedAt: sql<Date>`now()`,
              updatedBy: author,
              version: sql<number>`approval_workflows.version + 1`,
            }),
          )
          .returning(["steps", "version"])
          .executeTakeFirstOrThrow();
        await addChange(trx, {
          record: historyRecord,
          kind: kept.version === 0 ? "added" : "edited",
          by: author,
          before: kept.version === 0 ? null : { steps: before },
          after: { id: accountId, ...row },
        });
        // Not `recordAndAnnounce`, whose Event would carry the steps.
        await addToOutbox(trx, {
          source: timeSource,
          detailType: approvalWorkflowChangedDetailType,
          detail: {
            id: newId(),
            by: author,
            accountId,
            accountName: account.name,
            workflow: steps ? "own" : "default",
            path: `${sectionPaths.approvals}/${accountId}`,
          },
        } satisfies ApprovalWorkflowChangedEvent);
        return { ok: true };
      });
    },
  };
}

/** Whether each Type the steps name is one, Archived or not. */
async function typesExist(
  trx: Transaction<DB>,
  steps: readonly ApprovalStep[],
): Promise<boolean> {
  const named = [...new Set(steps.flatMap(({ typeIds }) => typeIds ?? []))];
  if (named.length === 0) return true;
  const found = await trx
    .selectFrom("types")
    .select("id")
    .where("id", "in", named)
    .execute();
  return found.length === named.length;
}
