/**
 * What a Worker may do to their own Time off, by its state: change
 * a Requested request's dates freely within what they could ask fresh, or
 * from its first day where that's further back, or withdraw it; cancel Approved Leave that hasn't begun, and otherwise only
 * give back its days still to come; change or cancel Recorded Time off as
 * far back as they could have backdated it. Anything else is an
 * Approver's. Pure and client-safe; today is always an argument.
 */
import { dayNumber } from "./days.ts";
import type { Backdating } from "./policies.ts";
import {
  earliestFirstDay,
  slotsOf,
  type TimeOffSpan,
  type TimeOffState,
} from "./time-off.ts";

export interface OwnTimeOff {
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

export type OwnChange =
  { kind: "dates"; earliest?: string } | { kind: "giveBack" };

export interface WorkerMay {
  change?: OwnChange;
  end?: true;
  cancel?: "withdraw" | "cancel";
}

export function workerMay(
  timeOff: OwnTimeOff,
  backdating: Backdating | undefined,
  today: string,
): WorkerMay {
  switch (timeOff.state) {
    case "requested": {
      if (backdating === undefined) return { cancel: "withdraw" };
      const limit = earliestFirstDay(backdating, today);
      // One recorded for them may begin further back: it may stay there.
      const earliest =
        limit !== undefined && timeOff.firstDay < limit
          ? timeOff.firstDay
          : limit;
      return {
        change: { kind: "dates", ...(earliest ? { earliest } : {}) },
        cancel: "withdraw",
      };
    }
    case "approved": {
      if (timeOff.lastDay === null || timeOff.lastDay < today) return {};
      return {
        change: { kind: "giveBack" },
        ...(timeOff.firstDay > today ? { cancel: "cancel" as const } : {}),
      };
    }
    case "recorded": {
      // Open Absence is the Worker's to end, however far back it began:
      // ending it is its own action, not a change of dates.
      const end = timeOff.lastDay === null ? { end: true as const } : {};
      if (backdating === undefined) return end;
      const earliest = earliestFirstDay(backdating, today);
      if (earliest !== undefined && timeOff.firstDay < earliest) return end;
      return {
        ...(timeOff.lastDay === null
          ? end
          : { change: { kind: "dates", ...(earliest ? { earliest } : {}) } }),
        cancel: "cancel",
      };
    }
    case "declined":
    case "cancelled":
      return {};
  }
}

export function ownChangeProblem(
  timeOff: OwnTimeOff,
  span: TimeOffSpan,
  backdating: Backdating | undefined,
  today: string,
):
  | { problem: "notAllowed" | "notGivingBack" | "unchanged" }
  | { problem: "tooFarBack"; earliest: string }
  | undefined {
  const { change } = workerMay(timeOff, backdating, today);
  if (!change || timeOff.lastDay === null) return { problem: "notAllowed" };
  const before = slotsOf({ ...timeOff, lastDay: timeOff.lastDay });
  const after = slotsOf(span);
  if (before.from === after.from && before.to === after.to) {
    return { problem: "unchanged" };
  }
  if (change.kind === "dates") {
    return change.earliest !== undefined && span.firstDay < change.earliest
      ? { problem: "tooFarBack", earliest: change.earliest }
      : undefined;
  }
  // Giving back: the new span sits inside the old, and every half day it
  // gives up is today's or later.
  const firstToCome = dayNumber(today) * 2;
  const inside = after.from >= before.from && after.to <= before.to;
  const givesBackDaysGone =
    (after.from > before.from && before.from < firstToCome) ||
    (after.to < before.to && after.to + 1 < firstToCome);
  return inside && !givesBackDaysGone
    ? undefined
    : { problem: "notGivingBack" };
}
