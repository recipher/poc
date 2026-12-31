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
import { monthEnd } from "../lib/schedules/days.ts";
import {
  payPeriodContaining,
  schedulablePayPeriods,
  todayInUtc,
  type PayPeriod,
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
  type CyclePattern,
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

export interface OffCycleGeneration {
  id: string;
  payGroupId: string;
  offCycleId: string;
  madeAt: Date;
  madeBy: Author;
  outcome: OffCycleOutcome;
}

export type GenerateRefusal =
  | "notFound"
  | "payGroupArchived"
  | "legalEntityArchived"
  | "supplementaryCycleArchived"
  | "outOfRange"
  | "noMilestoneSet";

export type GenerateSchedulesResult = Result<Generation, GenerateRefusal>;

export interface UnmadePeriod {
  first: string;
  reasons: UnmadeReason[];
}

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

export async function generateSchedules(
  db: Kysely<DB>,
  author: Author,
  cycle: CycleKey,
  range: { from: string; to: string },
): Promise<GenerateSchedulesResult> {
  return inTransaction(db, (trx) =>
    generateSchedulesIn(trx, author, cycle, range),
  );
}

/**
 * Generates `cycle`'s Schedules in `trx`, its caller's transaction, taking
 * the Pay group's row lock first. A refusal leaves `trx` usable, with
 * nothing written.
 */
export async function generateSchedulesIn(
  trx: Transaction<DB>,
  author: Author,
  cycle: CycleKey,
  { from, to }: { from: string; to: string },
): Promise<GenerateSchedulesResult> {
  const locked = await lockCycle(trx, cycle);
  if (!locked.ok) return locked;
  const periods = schedulablePayPeriods(
    locked.value.structure,
    todayInUtc(),
  ).filter(({ first }) => first >= from && first <= to);
  if (periods[0]?.first !== from || periods.at(-1)?.first !== to || from > to) {
    return { ok: false, failure: "outOfRange" };
  }
  return generatePeriods(trx, author, cycle, periods);
}

/**
 * `generateSchedulesIn` for a Bulk generation, whose range was settled when
 * it started: Pay periods that have passed since are left out, `allPassed`
 * once none is left. `outOfRange` when the Cycle's Pay periods have changed,
 * by its Pay frequency or Period start, so that `from` no longer starts one,
 * or `to` isn't the last to start by the end of `throughMonth`: the range
 * would leave some of its months out.
 */
export async function generateInBulkIn(
  trx: Transaction<DB>,
  author: Author,
  cycle: CycleKey,
  {
    from,
    to,
    throughMonth,
  }: { from: string; to: string; throughMonth: string },
  bulkGenerationId: string,
): Promise<Result<Generation, GenerateRefusal | "allPassed">> {
  const locked = await lockCycle(trx, cycle);
  if (!locked.ok) return locked;
  const { structure } = locked.value;
  if (
    payPeriodContaining(structure, from).first !== from ||
    payPeriodContaining(structure, monthEnd(throughMonth)).first !== to
  ) {
    return { ok: false, failure: "outOfRange" };
  }
  const periods = schedulablePayPeriods(structure, todayInUtc()).filter(
    ({ first }) => first >= from && first <= to,
  );
  if (periods.length === 0) return { ok: false, failure: "allPassed" };
  return generatePeriods(trx, author, cycle, periods, bulkGenerationId);
}

/**
 * Takes `cycle`'s Pay group's row lock in `trx`, and reads its pattern
 * under it, which every write of the cycle holds: a refusal for an unknown
 * or Archived one.
 */
async function lockCycle(
  trx: Transaction<DB>,
  cycle: CycleKey,
): Promise<Result<CyclePattern, GenerateRefusal>> {
  if (!ulid.test(cycle.payGroupId)) return { ok: false, failure: "notFound" };
  const refused = await lockPayGroupSchedules(trx, cycle.payGroupId);
  if (refused) return { ok: false, failure: refused };
  const pattern = await cyclePatternOf(trx, cycle);
  if (!pattern) return { ok: false, failure: "notFound" };
  if (pattern.archived) {
    return { ok: false, failure: "supplementaryCycleArchived" };
  }
  return { ok: true, value: pattern };
}

/**
 * Generates `cycle`'s Schedules for `periods`, one or more in a row, in
 * `trx`, which holds its Pay group's row lock.
 */
async function generatePeriods(
  trx: Transaction<DB>,
  author: Author,
  cycle: CycleKey,
  periods: readonly PayPeriod[],
  bulkGenerationId: string | null = null,
): Promise<Result<Generation, "noMilestoneSet">> {
  const from = periods[0]!.first;
  const to = periods.at(-1)!.first;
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
      payGroupId: cycle.payGroupId,
      supplementaryCycleId: supplementaryCycleIdOf(cycle),
      bulkGenerationId,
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
}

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
