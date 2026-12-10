import type { MilestoneSetKind } from "./milestone-sets";
import type { PayFrequency } from "./pay-groups";

/**
 * The kind of Milestone set a Legal Entity's Pay groups use: Internal for
 * an Internal Legal Entity, External for one that belongs to an Account.
 */
export const milestoneSetKindOf = (
  accountId: string | null,
): MilestoneSetKind => (accountId === null ? "internal" : "external");

/**
 * Why a Pay group can't newly name a Milestone set: there's no such set
 * (`milestoneSetUnavailable`), it's of another Pay frequency
 * (`milestoneSetOtherFrequency`) or kind (`milestoneSetOtherKind`), or it's
 * Archived (`milestoneSetArchived`).
 */
export type MilestoneSetRefusal =
  | "milestoneSetUnavailable"
  | "milestoneSetOtherFrequency"
  | "milestoneSetOtherKind"
  | "milestoneSetArchived";

/** Each refusal as the Pay group form says it, at its Milestone set. */
const milestoneSetRefusals = {
  milestoneSetUnavailable: "That milestone set is no longer available",
  milestoneSetOtherFrequency: "That milestone set is for another pay frequency",
  milestoneSetOtherKind:
    "That milestone set is for another kind of legal entity",
  milestoneSetArchived: "That milestone set is archived now",
} as const satisfies Record<MilestoneSetRefusal, string>;

/** A refused Milestone set as the Pay group form's error at its field. */
export const milestoneSetRefused = (refusal: MilestoneSetRefusal) => ({
  milestoneSetId: milestoneSetRefusals[refusal],
});

/** What the Pay group form offers as a Milestone set. */
export interface MilestoneSetOption {
  id: string;
  name: string;
  frequency: PayFrequency;
  kind: MilestoneSetKind;
  isDefault: boolean;
  archived: boolean;
}

/**
 * What the Pay group form's Milestone set select offers a Pay group of
 * `frequency` whose Legal Entity's Pay groups use `kind`'s sets, from
 * `sets`: the default's name, for "Default (<name>)", then the open sets of
 * that frequency and kind, by the order given, the default too, as a Pay
 * group may name it, and `own`, the set it already names, even if it's
 * since been Archived. Only Default when
 * the frequency or kind isn't known yet.
 */
export function milestoneSetOptionsFor(
  sets: readonly MilestoneSetOption[],
  frequency: PayFrequency | undefined,
  kind: MilestoneSetKind | undefined,
  own?: string | null,
) {
  const fits = (set: MilestoneSetOption) =>
    set.frequency === frequency && set.kind === kind;
  return {
    defaultName: sets.find((set) => set.isDefault && fits(set))?.name,
    options: sets.filter(
      (set) => fits(set) && (!set.archived || set.id === own),
    ),
  };
}
