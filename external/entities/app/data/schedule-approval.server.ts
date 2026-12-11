// Approving a Pay group's Drafts (#539): each becomes Live, the next
// version of its period, Superseding the Live one before it.
import type { Author, Result } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { todayInUtc } from "../lib/schedules/pay-periods.ts";
import { ulid } from "../lib/ulid.ts";

import {
  addScheduleChange,
  listSchedulesIn,
} from "./schedule-records.server.ts";

/** A Draft approved: its period's first day and the version it became. */
export interface Approved {
  first: string;
  number: number;
}

/**
 * Why nothing was approved: the Pay group is unknown, it or its Legal
 * Entity is Archived, a chosen period is wholly past (UTC), or a chosen
 * Draft isn't one of its Drafts any more (replaced, discarded or approved
 * since the page loaded).
 */
export type ApproveRefusal =
  | "notFound"
  | "payGroupArchived"
  | "legalEntityArchived"
  | "periodPast"
  | "changed";

export type ApproveSchedulesResult = Result<Approved[], ApproveRefusal>;

/**
 * Approves the Pay group `payGroupId`'s Drafts `draftIds`, by `author`,
 * together in one transaction, once it holds the Pay group's row lock:
 * each becomes Live, numbered on from its period's last version (from 1),
 * and the Live Schedule it replaces, if any, Superseded. Each gets an
 * `approved` Change, from the Superseded dates, if any, to its own, each
 * with its number. Order and gaps don't matter. Nothing is approved if
 * any refusal applies. The approved, by period.
 */
export async function approveSchedules(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  draftIds: readonly string[],
): Promise<ApproveSchedulesResult> {
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom("payGroups")
      .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
      .select([
        "payGroups.archived",
        "legalEntities.archived as legalEntityArchived",
      ])
      .where("payGroups.id", "=", payGroupId)
      .forUpdate("payGroups")
      .executeTakeFirst();
    if (!locked) return { ok: false, failure: "notFound" };
    if (locked.archived) return { ok: false, failure: "payGroupArchived" };
    if (locked.legalEntityArchived) {
      return { ok: false, failure: "legalEntityArchived" };
    }

    const chosen = new Set(draftIds);
    const periods = (await listSchedulesIn(trx, payGroupId)).filter(
      ({ draft }) => draft && chosen.has(draft.id),
    );
    if (periods.length !== chosen.size) {
      return { ok: false, failure: "changed" };
    }
    const today = todayInUtc();
    if (periods.some(({ last }) => last < today)) {
      return { ok: false, failure: "periodPast" };
    }

    const approvedAt = new Date();
    const approved: Approved[] = [];
    for (const { first, draft, versions } of periods) {
      const [latest] = versions;
      const live = latest?.state === "live" ? latest : undefined;
      if (live) {
        await trx
          .updateTable("schedules")
          .set({ state: "superseded" })
          .where("id", "=", live.id)
          .execute();
      }
      const number = (latest?.number ?? 0) + 1;
      await trx
        .updateTable("schedules")
        .set({ state: "live", number, approvedAt, approvedBy: author })
        .where("id", "=", draft!.id)
        .execute();
      await addScheduleChange(trx, {
        payGroupId,
        first,
        kind: "approved",
        by: author,
        before: live ? live.dates : null,
        after: draft!.dates,
        numbers: { before: live?.number, after: number },
      });
      approved.push({ first, number });
    }
    return { ok: true, value: approved };
  });
}
