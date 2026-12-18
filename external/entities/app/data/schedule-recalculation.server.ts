// Recalculating Drafts: a Draft that today's data would no longer
// make as it is is Out of date, and must be generated again before it can
// be approved.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CycleKey } from "../lib/schedules/schedule-keys.ts";
import { calculateSchedule, sameSchedule } from "../lib/schedules/schedule.ts";

import { loadScheduleInputs } from "./schedule-inputs.server.ts";
import type {
  ListedSchedule,
  PeriodSchedules,
} from "./schedule-records.server.ts";

/** A Draft, and whether it's Out of date. */
export interface ReviewedDraft extends ListedSchedule {
  outOfDate: boolean;
}

/** A Pay period's Schedules, its Draft, if any, recalculated. */
export interface ReviewedPeriod extends Omit<PeriodSchedules, "draft"> {
  draft: ReviewedDraft | undefined;
}

/**
 * The Cycle `cycle`'s `periods`, each Draft recalculated against
 * today's data, read in `db` (a transaction, when approving): the latest
 * version of its Milestone set, its Pay date structure, its Parties'
 * places, the Working weeks and the Country-years held. A Draft is Out of
 * date when that makes a different Schedule, or none (a Country-year no
 * longer held, a Party now missing, no Milestone set).
 */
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
