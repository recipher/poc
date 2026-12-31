// Supplementary cycles (ADR 0089): a Pay group's named patterns beside its
// Regular cycle, each with a Pay frequency, Period start, Pay date rule and
// Milestone set of its own, paid by the Pay group's own Parties.
import { payGroupFields } from "./pay-group-checks";
import type { PayDateStructure } from "./pay-groups";
import { legalEntitiesPath } from "./search";

export interface SupplementaryCycle extends PayDateStructure {
  id: string;
  payGroupId: string;
  name: string;
  milestoneSetId: string | null;
  archived: boolean;
  createdAt: string;
}

export const supplementaryCyclesTabOf = (legalEntityId: string) =>
  `${legalEntitiesPath}/${legalEntityId}/supplementary-cycles`;

/** Edit supplementary cycle's address, for the cycle `cycle`. */
export const supplementaryCycleEditOf = (
  legalEntityId: string,
  { payGroupId, id }: Pick<SupplementaryCycle, "payGroupId" | "id">,
) =>
  `${legalEntitiesPath}/${legalEntityId}/pay-groups/${payGroupId}/supplementary-cycles/${id}/edit`;

/**
 * Beneath a cycle's Pay frequency and Period start that its own Live
 * Schedules fix (ADR 0060, per Cycle).
 */
export const supplementaryCycleFixedHint =
  "Fixed: this Cycle has Live Schedules";

/** The id of a Pay group's group on the Supplementary cycles tab. */
export const cyclesOfPayGroupAnchor = (payGroupId: string) =>
  `cycles-of-${payGroupId}`;

/** The id of a Supplementary cycle's row on the Supplementary cycles tab. */
export const supplementaryCycleAnchor = (id: string) =>
  `supplementary-cycle-${id}`;

/** `1 supplementary cycle`, `2 supplementary cycles`. */
export const supplementaryCyclesInWords = (count: number) =>
  `${count} Supplementary cycle${count === 1 ? "" : "s"}`;

/**
 * The fields the Supplementary cycle form submits, in its order: a Pay
 * group's, but its Payroll provider, as its Pay group's Parties pay it.
 */
export const supplementaryCycleFields = payGroupFields.filter(
  (field) => field !== "payGroupPayrollProviderId",
);
