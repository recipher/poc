import type { MilestoneSetKind } from "./milestone-sets";
import type { PayFrequency } from "./pay-groups";

export const milestoneSetKindOf = (
  accountId: string | null,
): MilestoneSetKind => (accountId === null ? "internal" : "external");

export type MilestoneSetRefusal =
  | "milestoneSetUnavailable"
  | "milestoneSetOtherFrequency"
  | "milestoneSetOtherKind"
  | "milestoneSetArchived";

const milestoneSetRefusals = {
  milestoneSetUnavailable: "That milestone set is no longer available",
  milestoneSetOtherFrequency: "That milestone set is for another pay frequency",
  milestoneSetOtherKind:
    "That milestone set is for another kind of legal entity",
  milestoneSetArchived: "That milestone set is archived now",
} as const satisfies Record<MilestoneSetRefusal, string>;

export const milestoneSetRefused = (refusal: MilestoneSetRefusal) => ({
  milestoneSetId: milestoneSetRefusals[refusal],
});

export interface MilestoneSetOption {
  id: string;
  name: string;
  frequency: PayFrequency;
  kind: MilestoneSetKind;
  isDefault: boolean;
  archived: boolean;
}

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
