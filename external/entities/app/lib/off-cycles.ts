// Off-cycles (ADR 0089): a Pay group's named one-offs beside its Cycles,
// each paid on a Pay date an Administrator picks, with no Pay period, by
// the Pay group's own Parties.
import { partsOf } from "./schedules/days";

export interface OffCycle {
  id: string;
  payGroupId: string;
  name: string;
  payDate: string;
  milestoneSetId: string | null;
  archived: boolean;
  createdAt: string;
}

export function pickablePayDates(today: string) {
  return { from: today, to: `${partsOf(today).year + 1}-12-31` };
}

/** Whether `payDate` may be picked for an Off-cycle on `today`. */
export function isPickablePayDate(payDate: string, today: string) {
  const { from, to } = pickablePayDates(today);
  return payDate >= from && payDate <= to;
}

/**
 * Why a Supplementary cycle's or Off-cycle's name is refused: `holder`,
 * one of the Pay group `payGroupName`'s Supplementary cycles or
 * Off-cycles, has it, ignoring case.
 */
export function cycleNameTaken(
  payGroupName: string,
  holder: { name: string; archived: boolean },
) {
  return `${payGroupName} already has a Cycle or Off-cycle called ${holder.name}${holder.archived ? " (Archived)" : ""}`;
}

/** Why an Off-cycle whose picked Pay date is past can't be generated. */
export const payDatePastRefusal =
  "Its Pay date has passed: choose a new one to generate";
