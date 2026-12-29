import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CycleKey, OffCycleKey } from "../lib/schedules/schedule-keys.ts";
import {
  calculateOffCycleSchedule,
  calculateSchedule,
  sameSchedule,
  type OffCycleScheduleInputs,
  type ScheduleInputs,
} from "../lib/schedules/schedule.ts";

import {
  loadOffCycleScheduleInputs,
  loadScheduleInputs,
} from "./schedule-inputs.server.ts";
import type {
  ListedSchedule,
  OffCycleSchedules,
  PeriodSchedules,
} from "./schedule-records.server.ts";

export interface ReviewedDraft<
  Inputs extends ScheduleInputs | OffCycleScheduleInputs = ScheduleInputs,
> extends ListedSchedule<Inputs> {
  outOfDate: boolean;
}

export interface ReviewedOffCycle extends Omit<OffCycleSchedules, "draft"> {
  draft: ReviewedDraft<OffCycleScheduleInputs> | undefined;
}

export async function recalculateOffCycleDraft(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
  schedules: OffCycleSchedules,
): Promise<ReviewedOffCycle> {
  const { draft, versions } = schedules;
  if (!draft) return { draft, versions };
  const input = (await loadOffCycleScheduleInputs(db, offCycle))?.input;
  const outcome = input && calculateOffCycleSchedule(input);
  const outOfDate =
    outcome?.kind !== "made" ||
    !sameSchedule(outcome.schedule, {
      dates: draft.dates.map((date) => ({ ...date, movedBecause: [] })),
      inputs: draft.inputs,
    });
  return { versions, draft: { ...draft, outOfDate } };
}

export async function offCycleLandingOf(
  db: Kysely<DB>,
  offCycle: OffCycleKey,
): Promise<string | undefined> {
  const input = (await loadOffCycleScheduleInputs(db, offCycle))?.input;
  if (!input) return undefined;
  const outcome = calculateOffCycleSchedule(input);
  if (outcome.kind === "unmade") return undefined;
  const payDateAt = input.milestoneSetVersion.milestones.findIndex(
    ({ side }) => side === "pay-date",
  );
  return outcome.schedule.dates[payDateAt]?.landed;
}

export interface ReviewedPeriod extends Omit<PeriodSchedules, "draft"> {
  draft: ReviewedDraft | undefined;
}

export async function recalculateDrafts(
  db: Kysely<DB>,
  cycle: CycleKey,
  periods: readonly PeriodSchedules[],
): Promise<ReviewedPeriod[]> {
  const drafted = periods.filter(({ draft }) => draft);
  const loaded =
    drafted.length === 0
      ? undefined
      : await loadScheduleInputs(db, cycle, {
          from: drafted[0]!.first,
          to: drafted.at(-1)!.last,
        });
  return periods.map(({ draft, ...period }) => {
    if (!draft) return { ...period, draft };
    const input = loaded?.input;
    const outcome =
      input &&
      calculateSchedule(input, { first: period.first, last: period.last });
    const outOfDate =
      outcome?.kind !== "made" ||
      !sameSchedule(outcome.schedule, {
        period: { first: period.first, last: period.last },
        dates: draft.dates.map((date) => ({ ...date, movedBecause: [] })),
        inputs: draft.inputs,
      });
    return { ...period, draft: { ...draft, outOfDate } };
  });
}
