// Generating a Pay group's Schedules: a Generation, and a Draft for each
// period that needs one (ADR 0057).
import { newId, type Author, type Result } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { PeriodOutcome } from "../lib/schedules/generations.ts";
import {
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods.ts";
import {
  calculateSchedule,
  sameSchedule,
  type UnmadeReason,
} from "../lib/schedules/schedule.ts";
import { ulid } from "../lib/ulid.ts";

import { loadScheduleInputs } from "./schedule-inputs.server.ts";
import {
  addScheduleChange,
  changeDatesOf,
  discardDrafts,
  discardReasons,
  insertDraft,
  storedSchedules,
} from "./schedule-records.server.ts";
import { inTransaction } from "./writes.server.ts";

/**
 * One run of generating a Pay group's Schedules: its range, by its first
 * and last periods' first days, when and by whom it ran, and what it did
 * to each period, in order.
 */
export interface Generation {
  id: string;
  payGroupId: string;
  from: string;
  to: string;
  madeAt: Date;
  madeBy: Author;
  outcomes: PeriodOutcome[];
}

/** Why a Generation wasn't run. */
export type GenerateRefusal =
  | "notFound"
  | "payGroupArchived"
  | "legalEntityArchived"
  | "outOfRange"
  | "noMilestoneSet";

export type GenerateSchedulesResult = Result<Generation, GenerateRefusal>;

/** A Pay period that can't be made now, by its first day, and why. */
export interface UnmadePeriod {
  first: string;
  reasons: UnmadeReason[];
}

/**
 * The Pay periods a Generation of the Pay group `payGroupId` would skip
 * now, of those it may have Schedules for (from the one containing today,
 * UTC), each with why, by the same calculation as generating: none for an
 * unknown id, or one with no Milestone set.
 */
export async function unmadePeriods(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<UnmadePeriod[]> {
  if (!ulid.test(payGroupId)) return [];
  const structure = await db
    .selectFrom("payGroups")
    .select(["frequency", "periodStart"])
    .where("id", "=", payGroupId)
    .executeTakeFirst();
  if (!structure) return [];
  const periods = schedulablePayPeriods(structure, todayInUtc());
  if (periods.length === 0) return [];
  const loaded = await loadScheduleInputs(db, payGroupId, {
    from: periods[0]!.first,
    to: periods.at(-1)!.last,
  });
  const input = loaded?.input;
  if (!input) return [];
  return periods.flatMap((period) => {
    const outcome = calculateSchedule(input, period);
    return outcome.kind === "unmade"
      ? [{ first: period.first, reasons: outcome.reasons }]
      : [];
  });
}

/**
 * Generates the Pay group `payGroupId`'s Schedules for the Pay periods
 * whose first days are `from` to `to`, by `author`, in one transaction,
 * once it holds the Pay group's row lock, so two Generations for one Pay
 * group run one after the other. Each period is calculated afresh: one
 * that can't be made is `skipped`, with its reasons, its Draft left as it
 * was; one that matches its Live Schedule is `unchanged`, any Draft of it
 * discarded (a `discarded` Change, "Matched Live"); one that matches its
 * Draft is `kept`, the Draft moved to this Generation with no Change; any
 * other gets a new Draft, `drafted`, replacing its Draft, with a
 * `generated` Change from the dates it had to the new ones. The range must
 * be periods a Pay group may have Schedules for, from the one containing
 * today (UTC), `from` no later than `to`. Refused for an Archived Pay
 * group or Legal Entity, and for one with no Milestone set.
 */
export async function generateSchedules(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  { from, to }: { from: string; to: string },
): Promise<GenerateSchedulesResult> {
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return inTransaction(db, async (trx) => {
    const locked = await trx
      .selectFrom("payGroups")
      .select(["frequency", "periodStart"])
      .where("id", "=", payGroupId)
      .forUpdate()
      .executeTakeFirst();
    if (!locked) return { ok: false, failure: "notFound" };
    const periods = schedulablePayPeriods(locked, todayInUtc()).filter(
      ({ first }) => first >= from && first <= to,
    );
    if (
      periods[0]?.first !== from ||
      periods.at(-1)?.first !== to ||
      from > to
    ) {
      return { ok: false, failure: "outOfRange" };
    }
    const loaded = (await loadScheduleInputs(trx, payGroupId, {
      from,
      to: periods.at(-1)!.last,
    }))!;
    if (loaded.payGroup.archived) {
      return { ok: false, failure: "payGroupArchived" };
    }
    if (loaded.legalEntityArchived) {
      return { ok: false, failure: "legalEntityArchived" };
    }
    const { input } = loaded;
    if (!input) return { ok: false, failure: "noMilestoneSet" };

    const [drafts, lives] = await Promise.all([
      storedSchedules(trx, payGroupId, "draft", { from, to }),
      storedSchedules(trx, payGroupId, "live", { from, to }),
    ]);
    const plans = periods.map((period) => {
      const outcome = calculateSchedule(input, period);
      const draft = drafts.get(period.first);
      const live = lives.get(period.first);
      if (outcome.kind === "unmade") {
        return {
          outcome: {
            first: period.first,
            kind: "skipped",
            reasons: outcome.reasons,
          } satisfies PeriodOutcome,
        };
      }
      const { schedule } = outcome;
      const kind =
        live && sameSchedule(live.schedule, schedule)
          ? "unchanged"
          : draft && sameSchedule(draft.schedule, schedule)
            ? "kept"
            : "drafted";
      return {
        outcome: { first: period.first, kind } satisfies PeriodOutcome,
        schedule,
        draft,
      };
    });

    const generation = await trx
      .insertInto("generations")
      .values({
        id: newId(),
        payGroupId,
        fromFirstDay: from,
        toFirstDay: to,
        madeBy: author,
        outcomes: JSON.stringify(plans.map(({ outcome }) => outcome)),
      })
      .returning([
        "id",
        "payGroupId",
        "fromFirstDay",
        "toFirstDay",
        "madeAt",
        "madeBy",
        "outcomes",
      ])
      .executeTakeFirstOrThrow();

    for (const { outcome, schedule, draft } of plans) {
      const change = { payGroupId, first: outcome.first, by: author };
      switch (outcome.kind) {
        case "kept":
          await trx
            .updateTable("schedules")
            .set({ generationId: generation.id })
            .where("id", "=", draft!.id)
            .execute();
          break;
        case "unchanged":
          if (draft) {
            await discardDrafts(
              trx,
              author,
              payGroupId,
              [
                {
                  id: draft.id,
                  first: outcome.first,
                  dates: changeDatesOf(draft.schedule),
                },
              ],
              discardReasons.matchedLive,
            );
          }
          break;
        case "drafted":
          if (draft) {
            await trx
              .deleteFrom("schedules")
              .where("id", "=", draft.id)
              .execute();
          }
          await insertDraft(trx, payGroupId, generation.id, input, schedule!);
          await addScheduleChange(trx, {
            ...change,
            kind: "generated",
            before: draft ? changeDatesOf(draft.schedule) : null,
            after: changeDatesOf(schedule!),
          });
          break;
      }
    }

    const { fromFirstDay, toFirstDay, ...rest } = generation;
    return {
      ok: true,
      value: { ...rest, from: fromFirstDay, to: toFirstDay },
    };
  });
}
