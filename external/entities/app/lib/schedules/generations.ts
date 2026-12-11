import type { PayDateStructure } from "../pay-groups";
import type { WorkingWeek } from "../working-weeks";
import type { Party, PartyPlace, UnmadeReason } from "./schedule";

/**
 * A Schedule's states (ADR 0057): a Draft, generated and not yet approved;
 * Live, approved; or Superseded, by a later version's approval.
 */
export const scheduleStates = ["draft", "live", "superseded"] as const;
export type ScheduleState = (typeof scheduleStates)[number];

/**
 * What a Generation did to one Pay period, by its first day: made a Draft
 * (`drafted`), found it matched its Live Schedule (`unchanged`) or its
 * Draft (`kept`), or couldn't make one (`skipped`), and why.
 */
export type PeriodOutcome =
  | { first: string; kind: "drafted" | "unchanged" | "kept" }
  | { first: string; kind: "skipped"; reasons: UnmadeReason[] };

/** A Schedule's copy of its Pay group's Pay date structure (ADR 0059). */
export type StoredStructure = PayDateStructure;

/** A Schedule's copy of the Parties its Milestones keep, with their places. */
export type StoredParties = Partial<Record<Party, PartyPlace>>;

/** A Schedule's copy of the Working week of each Country it used. */
export type StoredWorkingWeeks = WorkingWeek[];
