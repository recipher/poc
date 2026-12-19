// Schedule keys (ADR 0089): what addresses a Pay group's Schedules. A
// Cycle has at most one Draft and one Live for each of its Pay periods:
// the Pay group's Regular cycle, or one of its Supplementary cycles. An
// Off-cycle, which isn't a Cycle, has at most one of each.

/** A Pay group's Regular cycle: its own Pay frequency, Period start and rule. */
export interface RegularCycleKey {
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
export type CycleKey = RegularCycleKey | SupplementaryCycleKey;

/** The Regular cycle of the Pay group `payGroupId`. */
export const regularCycleOf = (payGroupId: string): RegularCycleKey => ({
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

/** One of a Pay group's Off-cycles: a one-off, with no Pay period. */
export interface OffCycleKey {
  kind: "off-cycle";
  payGroupId: string;
  offCycleId: string;
}

/** The Pay group `payGroupId`'s Off-cycle `offCycleId`. */
export const offCycleKeyOf = (
  payGroupId: string,
  offCycleId: string,
): OffCycleKey => ({ kind: "off-cycle", payGroupId, offCycleId });

/** What a Pay group's Schedules belong to: a Cycle or an Off-cycle. */
export type CycleOrOffCycle = CycleKey | OffCycleKey;

/** Whether `a` and `b` are the same Cycle. */
export const sameCycle = (a: CycleKey, b: CycleKey): boolean =>
  a.kind === b.kind &&
  a.payGroupId === b.payGroupId &&
  supplementaryCycleIdOf(a) === supplementaryCycleIdOf(b);

/**
 * The columns a `schedules` or `generations` row names `of` by: its
 * Supplementary cycle's id (none for the Regular cycle, or an Off-cycle)
 * and its Off-cycle's id (none for a Cycle).
 */
export const ownerColumnsOf = (
  of: CycleOrOffCycle,
): { supplementaryCycleId: string | null; offCycleId: string | null } =>
  of.kind === "off-cycle"
    ? { supplementaryCycleId: null, offCycleId: of.offCycleId }
    : { supplementaryCycleId: supplementaryCycleIdOf(of), offCycleId: null };

/** A Cycle's Schedule's key: its Cycle and its Pay period, by first day. */
export interface CycleScheduleKey {
  kind: "cycle";
  cycle: CycleKey;
  first: string;
}

/** An Off-cycle's Schedule's key: its Off-cycle alone. */
export interface OffCycleScheduleKey {
  kind: "off-cycle";
  offCycle: OffCycleKey;
}

/** A Schedule's key: a Cycle's Pay period, or an Off-cycle. */
export type ScheduleKey = CycleScheduleKey | OffCycleScheduleKey;

/** The Schedule key of `cycle`'s Schedule for the Pay period from `first`. */
export const cycleScheduleKeyOf = (
  cycle: CycleKey,
  first: string,
): CycleScheduleKey => ({ kind: "cycle", cycle, first });

/** The Schedule key of the Off-cycle `offCycle`'s one Schedule. */
export const offCycleScheduleKeyOf = (
  offCycle: OffCycleKey,
): OffCycleScheduleKey => ({ kind: "off-cycle", offCycle });

/**
 * The id of the `schedule` History record of the Schedules `key` names:
 * `<payGroupId>/<first>` for the Regular cycle, as in v1, never renamed,
 * `<payGroupId>/<cycleId>/<first>` for a Supplementary cycle and
 * `<payGroupId>/<offCycleId>` for an Off-cycle. Leading with the Pay group
 * lets its Changes tab find every Cycle's and Off-cycle's.
 */
export function scheduleRecordIdOf(key: ScheduleKey): string {
  if (key.kind === "off-cycle") {
    return `${key.offCycle.payGroupId}/${key.offCycle.offCycleId}`;
  }
  const { cycle, first } = key;
  return cycle.kind === "supplementary"
    ? `${cycle.payGroupId}/${cycle.supplementaryCycleId}/${first}`
    : `${cycle.payGroupId}/${first}`;
}

/** A Pay period's first day, as a record id's last part may be. */
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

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
  // A date names a Regular period; anything else, an Off-cycle's id.
  if (rest.length === 1) {
    return isoDate.test(rest[0]!)
      ? cycleScheduleKeyOf(regularCycleOf(group), rest[0]!)
      : offCycleScheduleKeyOf(offCycleKeyOf(group, rest[0]!));
  }
  if (rest.length === 2) {
    return cycleScheduleKeyOf(
      supplementaryCycleKeyOf(group, rest[0]!),
      rest[1]!,
    );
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
