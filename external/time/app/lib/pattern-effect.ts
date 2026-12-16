/**
 * What a proposed change to a Worker's Working patterns does, as the
 * preview works it out and the dialogs show it. Client-safe.
 */
import type { StandingState } from "./time-off.ts";

/** A Balance's figures, in its Type's unit. */
export interface BalanceFigures {
  entitlement: number;
  /** Taken, booked and awaiting a decision. */
  takenAndBooked: number;
  left: number;
}

/** A total counted of Time off: its days, and its minutes. */
export interface CountedTotal {
  days: number;
  minutes: number;
}

/**
 * What a change to a Worker's patterns does: the date it Recounts from,
 * whether that's a day gone, each Balance (a Type in a Leave year) and
 * each Standing Time off whose figures move, before and after, and the
 * Timesheet days that become or stop being Missing.
 */
export interface PatternEffect {
  from: string;
  daysGone: boolean;
  balances: {
    typeId: string;
    typeName: string;
    year: number;
    before: BalanceFigures;
    after: BalanceFigures;
  }[];
  timeOff: {
    id: string;
    typeName: string;
    firstDay: string;
    lastDay: string | null;
    state: StandingState;
    before: CountedTotal;
    after: CountedTotal;
  }[];
  newlyMissing: string[];
  noLongerMissing: string[];
}
