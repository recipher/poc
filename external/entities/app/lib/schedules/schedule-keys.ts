// Schedule keys (ADR 0089): what addresses a Pay group's Schedules. A
// Cycle has at most one Draft and one Live for each of its Pay periods:
// the Pay group's Regular cycle, or one of its Supplementary cycles.

/** A Pay group's Regular cycle: its own Pay frequency, Period start and rule. */
export interface RegularCycle {
  kind: "regular";
  payGroupId: string;
}

/** One of a Pay group's Supplementary cycles, a pattern of its own. */
export interface SupplementaryCycleKey {
  kind: "supplementary";
  payGroupId: string;
  supplementaryCycleId: string;
}

/** A Cycle whose Schedules a Generation makes, one per Pay period. */
export type CycleKey = RegularCycle | SupplementaryCycleKey;

/** The Regular cycle of the Pay group `payGroupId`. */
export const regularCycleOf = (payGroupId: string): RegularCycle => ({
  kind: "regular",
  payGroupId,
});

/** The Pay group `payGroupId`'s Supplementary cycle `supplementaryCycleId`. */
export const supplementaryCycleKeyOf = (
  payGroupId: string,
  supplementaryCycleId: string,
): SupplementaryCycleKey => ({
  kind: "supplementary",
  payGroupId,
  supplementaryCycleId,
});

/** The Supplementary cycle's id of `cycle`, `null` for a Regular cycle. */
export const supplementaryCycleIdOf = (cycle: CycleKey): string | null =>
  cycle.kind === "supplementary" ? cycle.supplementaryCycleId : null;

/** Whether `a` and `b` are the same Cycle. */
export const sameCycle = (a: CycleKey, b: CycleKey): boolean =>
  a.kind === b.kind &&
  a.payGroupId === b.payGroupId &&
  supplementaryCycleIdOf(a) === supplementaryCycleIdOf(b);

/** A Schedule's key: its Cycle and its Pay period, by first day. */
export interface ScheduleKey {
  cycle: CycleKey;
  first: string;
}

/**
 * The id of the `schedule` History record of the Schedules `key` names:
 * `<payGroupId>/<first>` for the Regular cycle, as in v1, never renamed,
 * and `<payGroupId>/<cycleId>/<first>` for a Supplementary cycle. Leading
 * with the Pay group lets its Changes tab find every Cycle's.
 */
export const scheduleRecordIdOf = ({ cycle, first }: ScheduleKey): string =>
  cycle.kind === "supplementary"
    ? `${cycle.payGroupId}/${cycle.supplementaryCycleId}/${first}`
    : `${cycle.payGroupId}/${first}`;

/**
 * The Schedule key a `schedule` History record id of the Pay group
 * `payGroupId` names, as `scheduleRecordIdOf` makes it: `undefined` for
 * another Pay group's, or a shape it doesn't make.
 */
export function scheduleKeyOf(
  payGroupId: string,
  recordId: string,
): ScheduleKey | undefined {
  const [group, ...rest] = recordId.split("/");
  if (group !== payGroupId) return undefined;
  if (rest.length === 1)
    return { cycle: regularCycleOf(group), first: rest[0]! };
  if (rest.length === 2) {
    return {
      cycle: supplementaryCycleKeyOf(group, rest[0]!),
      first: rest[1]!,
    };
  }
  return undefined;
}

/**
 * The Cycle a page's `cycle` search parameter or form field names, of the
 * Pay group `payGroupId`: a Supplementary cycle by its id, the Regular
 * cycle for none.
 */
export const cycleKeyFrom = (
  payGroupId: string,
  value: string | null | undefined,
): CycleKey =>
  value
    ? supplementaryCycleKeyOf(payGroupId, value)
    : regularCycleOf(payGroupId);
