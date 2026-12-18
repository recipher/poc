// Schedule keys (ADR 0089): what addresses a Pay group's Schedules. A
// Cycle has at most one Draft and one Live for each of its Pay periods.
// A Pay group's one Cycle is its Regular cycle.

/** A Pay group's Regular cycle: its own Pay frequency, Period start and rule. */
export interface RegularCycle {
  kind: "regular";
  payGroupId: string;
}

/** A Cycle whose Schedules a Generation makes, one per Pay period. */
export type CycleKey = RegularCycle;

/** The Regular cycle of the Pay group `payGroupId`. */
export const regularCycleOf = (payGroupId: string): RegularCycle => ({
  kind: "regular",
  payGroupId,
});

/** Whether `a` and `b` are the same Cycle. */
export const sameCycle = (a: CycleKey, b: CycleKey): boolean =>
  a.kind === b.kind && a.payGroupId === b.payGroupId;

/** A Schedule's key: its Cycle and its Pay period, by first day. */
export interface ScheduleKey {
  cycle: CycleKey;
  first: string;
}

/**
 * The id of the `schedule` History record of the Schedules `key` names:
 * `<payGroupId>/<first>` for the Regular cycle, as in v1, never renamed.
 * Leading with the Pay group lets its Changes tab find every Cycle's.
 */
export const scheduleRecordIdOf = ({ cycle, first }: ScheduleKey): string =>
  `${cycle.payGroupId}/${first}`;
