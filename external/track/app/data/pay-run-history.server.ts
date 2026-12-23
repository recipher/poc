// A Pay run's History and its Milestones' (ADRs 0018, 0027): the record
// kinds, and the fields each kind's Changes hold, so every write that adds
// a Change, and every read, agree on them.
import type { Selectable } from "kysely";

import type { PayRunMilestones, PayRuns } from "../../db/types.ts";

/** The record kind of a Pay run's own Changes. Never rename it. */
export const payRunRecord = "pay-run";

/** The record kind of a Pay run's Milestones' Changes. Never rename it. */
export const payRunMilestoneRecord = "pay-run-milestone";

/**
 * A Pay run as its History holds it: the Schedule version it holds, its
 * Pay date and its Pay period, with its id and `version`.
 */
export function payRunFields(
  row: Pick<
    Selectable<PayRuns>,
    | "id"
    | "version"
    | "scheduleNumber"
    | "payDate"
    | "periodFirstDay"
    | "periodLastDay"
  >,
) {
  return {
    id: row.id,
    version: row.version,
    scheduleNumber: row.scheduleNumber,
    payDate: row.payDate,
    periodFirstDay: row.periodFirstDay,
    periodLastDay: row.periodLastDay,
  };
}

/**
 * A Milestone as its History holds it: its name, planned date, Milestone
 * state, reason and completion time, with its id and `version`.
 */
export function milestoneFields(
  row: Pick<
    Selectable<PayRunMilestones>,
    | "id"
    | "version"
    | "name"
    | "plannedDate"
    | "state"
    | "reason"
    | "completedAt"
  >,
) {
  return {
    id: row.id,
    version: row.version,
    name: row.name,
    plannedDate: row.plannedDate,
    state: row.state,
    reason: row.reason,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

/**
 * The reason a supersession's Changes give, by System: the Schedule
 * version `number` it moved the Pay run to.
 */
export const supersessionReason = (number: number) =>
  `Schedule version ${number}`;
