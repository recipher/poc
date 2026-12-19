// Off-cycles (ADR 0089): a Pay group's named one-offs beside its Cycles,
// each paid on a Pay date an Administrator picks, with no Pay period, by
// the Pay group's own Parties.
import { partsOf } from "./schedules/days";

/** An Off-cycle, as the pages show it. */
export interface OffCycle {
  id: string;
  payGroupId: string;
  name: string;
  /** Its Pay date as picked, before any move off a non-working day. */
  payDate: string;
  /**
   * Its own Milestone set, an Off-cycle milestone set, or `null` when it
   * follows the Off-cycle pool's default of its Pay group's kind.
   */
  milestoneSetId: string | null;
  archived: boolean;
  /** When it was added, ISO: its place among its Pay group's Off-cycles. */
  createdAt: string;
}

/**
 * The Pay dates an Off-cycle may be picked for on `today` (UTC): from
 * today to the end of next calendar year, the range Schedules cover.
 */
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
  return `${payGroupName} already has a cycle or off-cycle called ${holder.name}${holder.archived ? " (archived)" : ""}`;
}

/** Why an Off-cycle whose picked Pay date is past can't be generated. */
export const payDatePastRefusal =
  "Its Pay date has passed: pick a new one to generate";
