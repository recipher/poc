// Generating a Cycle's Schedules: a Generation, and a Draft for each
// period that needs one (ADRs 0057 and 0089). Or an Off-cycle's: a
// Generation, and its one Draft, should it need one.
import { newId, type Author, type Result } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type {
  OffCycleOutcome,
  PeriodOutcome,
} from "../lib/schedules/generations.ts";
import {
  schedulablePayPeriods,
  todayInUtc,
} from "../lib/schedules/pay-periods.ts";
import {
  cycleScheduleKeyOf,
  offCycleScheduleKeyOf,
  supplementaryCycleIdOf,
  type CycleKey,
  type OffCycleKey,
} from "../lib/schedules/schedule-keys.ts";
import {
  calculateOffCycleSchedule,
  calculateSchedule,
  sameSchedule,
  type UnmadeReason,
} from "../lib/schedules/schedule.ts";
import { ulid } from "../lib/ulid.ts";

import {
  cyclePatternOf,
  loadOffCycleScheduleInputs,
  loadScheduleInputs,
} from "./schedule-inputs.server.ts";
import {
  addScheduleChange,
  changeDatesOf,
  discardDrafts,
  discardReasons,
  insertDraft,
  lockPayGroupSchedules,
  storedOffCycleSchedule,
  storedSchedules,
} from "./schedule-records.server.ts";
import { inTransaction } from "./writes.server.ts";

/**
 * One run of generating a Cycle's Schedules: its Pay group, its
 * Supplementary cycle, `null` for the Regular cycle, its range, by its
 * first and last periods' first days, when and by whom it ran, and what
 * it did to each period, in order.
 */
export interface Generation {
  id: string;
  payGroupId: string;
  supplementaryCycleId: string | null;
  from: string;
  to: string;
  madeAt: Date;
  madeBy: Author;
  outcomes: PeriodOutcome[];
}

/**
 * One run of generating an Off-cycle's Schedule: its Pay group, its
 * Off-cycle, when and by whom it ran, and what it did to its one
 * Schedule.
 */
export interface OffCycleGeneration {
  id: string;
  payGroupId: string;
  offCycleId: string;
  madeAt: Date;
  madeBy: Author;
  outcome: OffCycleOutcome;
}

/** Why a Generation wasn't run. */
export type GenerateRefusal =
  | "notFound"
  | "payGroupArchived"
  | "legalEntityArchived"
  | "supplementaryCycleArchived"
  | "outOfRange"
  | "noMilestoneSet";

export type GenerateSchedulesResult = Result<Generation, GenerateRefusal>;

/** A Pay period that can't be made now, by its first day, and why. */
export interface UnmadePeriod {
  first: string;
  reasons: UnmadeReason[];
}

/**
 * The Pay periods a Generation of the Cycle `cycle` would skip
 * now, of those it may have Schedules for (from the one containing today,
 * UTC), by its own Pay frequency, each with why, by the same calculation
 * as generating: none for an unknown Pay group or cycle, or one with no
 * Milestone set.
 */
export async function unmadePeriods(
  db: Kysely<DB>,
  cycle: CycleKey,
): Promise<UnmadePeriod[]> {
  const pattern = await cyclePatternOf(db, cycle);
  if (!pattern) return [];
  const periods = schedulablePayPeriods(pattern.structure, todayInUtc());
  if (periods.length === 0) return [];
  const loaded = await loadScheduleInputs(db, cycle, {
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
 * Generates the Cycle `cycle`'s Schedules for the Pay periods whose first
 * days are `from` to `to`, by `author`, in one transaction, once it holds
 * its Pay group's row lock, so two Generations for one Pay group run one
 * after the other. Each period is calculated afresh: one
 * that can't be made is `skipped`, with its reasons, its Draft left as it
 * was; one that matches its Live Schedule is `unchanged`, any Draft of it
 * discarded (a `discarded` Change, "Matched Live"); one that matches its
 * Draft is `kept`, the Draft moved to this Generation with no Change; any
 * other gets a new Draft, `drafted`, replacing its Draft, with a
 * `generated` Change from the dates it had to the new ones. The range must
 * be periods a Pay group may have Schedules for, from the one containing
 * today (UTC), by the Cycle's own Pay frequency, `from` no later than
 * `to`. Refused for an unknown Pay group or cycle, or a cycle of another
 * Pay group, for an Archived Pay group, Legal Entity or Supplementary
 * cycle, and for a Cycle with no Milestone set.
 */
export async function generateSchedules(
  db: Kysely<DB>,
  author: Author,
  cycle: CycleKey,
  { from, to }: { from: string; to: string },
): Promise<GenerateSchedulesResult> {
  const { payGroupId } = cycle;
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return inTransaction(db, async (trx) => {
    const refused = await lockPayGroupSchedules(trx, payGroupId);
    if (refused) return { ok: false, failure: refused };
    // Read under the lock, which every write of the cycle holds.
    const pattern = await cyclePatternOf(trx, cycle);
    if (!pattern) return { ok: false, failure: "notFound" };
    if (pattern.archived) {
      return { ok: false, failure: "supplementaryCycleArchived" };
    }
    const periods = schedulablePayPeriods(
      pattern.structure,
      todayInUtc(),
    ).filter(({ first }) => first >= from && first <= to);
    if (
      periods[0]?.first !== from ||
      periods.at(-1)?.first !== to ||
      from > to
    ) {
      return { ok: false, failure: "outOfRange" };
    }
    const loaded = await loadScheduleInputs(trx, cycle, {
      from,
      to: periods.at(-1)!.last,
    });
    const input = loaded?.input;
    if (!input) return { ok: false, failure: "noMilestoneSet" };

    const [drafts, lives] = await Promise.all([
      storedSchedules(trx, cycle, "draft", { from, to }),
      storedSchedules(trx, cycle, "live", { from, to }),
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
        supplementaryCycleId: supplementaryCycleIdOf(cycle),
        fromFirstDay: from,
        toFirstDay: to,
        madeBy: author,
        outcomes: JSON.stringify(plans.map(({ outcome }) => outcome)),
      })
      .returning([
        "id",
        "payGroupId",
        "supplementaryCycleId",
        "fromFirstDay",
        "toFirstDay",
        "madeAt",
        "madeBy",
        "outcomes",
      ])
      .executeTakeFirstOrThrow();

    for (const { outcome, schedule, draft } of plans) {
      const key = cycleScheduleKeyOf(cycle, outcome.first);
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
              [
                {
                  id: draft.id,
                  key,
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
          await insertDraft(trx, cycle, generation.id, input, schedule!);
          await addScheduleChange(trx, {
            key,
            by: author,
            kind: "generated",
            before: draft ? changeDatesOf(draft.schedule) : null,
            after: changeDatesOf(schedule!),
          });
          break;
      }
    }

    // A Cycle's Generation has its range, and an outcome for each period.
    const { fromFirstDay, toFirstDay, outcomes, ...rest } = generation;
    return {
      ok: true,
      value: {
        ...rest,
        from: fromFirstDay!,
        to: toFirstDay!,
        outcomes: outcomes as PeriodOutcome[],
      },
    };
  });
}

/**
 * Generates the Off-cycle `offCycle`'s Schedule, by `author`, in `trx`,
 * which must hold its Pay group's row lock: a Generation with no range and
 * one outcome, as `generateSchedules` makes a period's. Its Schedule is
 * calculated afresh from its picked Pay date: `skipped`, with its reasons,
 * its Draft left as it was; `unchanged`, matching its Live Schedule, any
 * Draft discarded ("Matched Live"); `kept`, matching its Draft, moved to
 * this Generation; or `drafted`, replacing its Draft, with a `generated`
 * Change. Refused for an unknown Off-cycle and for one with no Milestone
 * set; the caller refuses the rest.
 */
export async function generateOffCycleIn(
  trx: Transaction<DB>,
  author: Author,
  offCycle: OffCycleKey,
): Promise<Result<OffCycleGeneration, "notFound" | "noMilestoneSet">> {
  const loaded = await loadOffCycleScheduleInputs(trx, offCycle);
  if (!loaded) return { ok: false, failure: "notFound" };
  const { input } = loaded;
  if (!input) return { ok: false, failure: "noMilestoneSet" };
  const calculated = calculateOffCycleSchedule(input);
  const [draft, live] = await Promise.all([
    storedOffCycleSchedule(trx, offCycle, "draft"),
    storedOffCycleSchedule(trx, offCycle, "live"),
  ]);
  const outcome: OffCycleOutcome =
    calculated.kind === "unmade"
      ? { kind: "skipped", reasons: calculated.reasons }
      : {
          kind:
            live && sameSchedule(live.schedule, calculated.schedule)
              ? "unchanged"
              : draft && sameSchedule(draft.schedule, calculated.schedule)
                ? "kept"
                : "drafted",
        };
  const generation = await trx
    .insertInto("generations")
    .values({
      id: newId(),
      payGroupId: offCycle.payGroupId,
      offCycleId: offCycle.offCycleId,
      fromFirstDay: null,
      toFirstDay: null,
      madeBy: author,
      outcomes: JSON.stringify([outcome]),
    })
    .returning(["id", "madeAt", "madeBy"])
    .executeTakeFirstOrThrow();
  const key = offCycleScheduleKeyOf(offCycle);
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
          [{ id: draft.id, key, dates: changeDatesOf(draft.schedule) }],
          discardReasons.matchedLive,
        );
      }
      break;
    case "drafted": {
      // Calculated, as it's drafted.
      const { schedule } = calculated as Extract<
        typeof calculated,
        { kind: "made" }
      >;
      if (draft) {
        await trx.deleteFrom("schedules").where("id", "=", draft.id).execute();
      }
      await insertDraft(trx, offCycle, generation.id, input, schedule);
      await addScheduleChange(trx, {
        key,
        by: author,
        kind: "generated",
        before: draft ? changeDatesOf(draft.schedule) : null,
        after: changeDatesOf(schedule),
      });
      break;
    }
  }
  return {
    ok: true,
    value: {
      ...generation,
      payGroupId: offCycle.payGroupId,
      offCycleId: offCycle.offCycleId,
      outcome,
    },
  };
}
