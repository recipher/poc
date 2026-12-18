// Supplementary cycles (ADR 0089): a Pay group's named patterns beside its
// Regular cycle, each with a Pay frequency, Period start, Pay date rule and
// Milestone set of its own, paid by the Pay group's own Parties.
import { payGroupFields } from "./pay-group-checks";
import type { PayDateStructure } from "./pay-groups";

/** A Supplementary cycle, as the pages show it. */
export interface SupplementaryCycle extends PayDateStructure {
  id: string;
  payGroupId: string;
  name: string;
  /**
   * Its own Milestone set, or `null` when it follows its Pay frequency and
   * its Pay group's kind's default.
   */
  milestoneSetId: string | null;
  archived: boolean;
  /** When it was added, ISO: its place among its Pay group's cycles. */
  createdAt: string;
}

/** The Legal Entity `legalEntityId`'s Supplementary cycles tab. */
export const supplementaryCyclesTabOf = (legalEntityId: string) =>
  `/entities/${legalEntityId}/supplementary-cycles`;

/** Edit supplementary cycle's address, for the cycle `cycle`. */
export const supplementaryCycleEditOf = (
  legalEntityId: string,
  { payGroupId, id }: Pick<SupplementaryCycle, "payGroupId" | "id">,
) =>
  `/entities/${legalEntityId}/pay-groups/${payGroupId}/supplementary-cycles/${id}/edit`;

/**
 * Beneath a cycle's Pay frequency and Period start that its own Live
 * Schedules fix (ADR 0060, per Cycle).
 */
export const supplementaryCycleFixedHint =
  "Fixed: this cycle has live schedules";

/** The id of a Pay group's group on the Supplementary cycles tab. */
export const cyclesOfPayGroupAnchor = (payGroupId: string) =>
  `cycles-of-${payGroupId}`;

/** The id of a Supplementary cycle's row on the Supplementary cycles tab. */
export const supplementaryCycleAnchor = (id: string) =>
  `supplementary-cycle-${id}`;

/** `1 supplementary cycle`, `2 supplementary cycles`. */
export const supplementaryCyclesInWords = (count: number) =>
  `${count} supplementary cycle${count === 1 ? "" : "s"}`;

/**
 * Why a cycle's name is refused: `holder`, another of the Pay group
 * `payGroupName`'s cycles, has it, ignoring case.
 */
export function supplementaryCycleNameTaken(
  payGroupName: string,
  holder: { name: string; archived: boolean },
) {
  return `${payGroupName} already has a cycle called ${holder.name}${holder.archived ? " (archived)" : ""}`;
}

/**
 * The fields the Supplementary cycle form submits, in its order: a Pay
 * group's, but its Payroll provider, as its Pay group's Parties pay it.
 */
export const supplementaryCycleFields = payGroupFields.filter(
  (field) => field !== "payGroupPayrollProviderId",
);
