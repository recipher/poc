/**
 * What a Worker may do to their own Time off, by its state (#658): change
 * a Requested request's dates freely within what they could ask fresh, or
 * withdraw it; cancel Approved Leave that hasn't begun, and otherwise only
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

/** The Worker's own Time off, as its rules read it. */
export interface OwnTimeOff {
  state: TimeOffState;
  firstDay: string;
  /** Its last day, or `null` while it has no end date. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/**
 * How a Worker may change their Time off's dates: freely, from `earliest`
 * (or as far back as they like without it), or only by giving back days
 * still to come, never adding or moving any.
 */
export type OwnChange =
  { kind: "dates"; earliest?: string } | { kind: "giveBack" };

/**
 * What a Worker may do to their own Time off: change its dates as
 * `change` says, give Open Absence a last day (`end`), and take it back
 * as `cancel` says, withdrawing a request or cancelling what stands. None
 * when it's an Approver's to do.
 */
export interface WorkerMay {
  change?: OwnChange;
  end?: true;
  cancel?: "withdraw" | "cancel";
}

/**
 * What a Worker may do, on `today`, to their own `timeOff`, whose Type
 * their Effective Policy backdates as `backdating`, or doesn't offer them
 * any more (`undefined`).
 */
export function workerMay(
  timeOff: OwnTimeOff,
  backdating: Backdating | undefined,
  today: string,
): WorkerMay {
  switch (timeOff.state) {
    case "requested": {
      if (backdating === undefined) return { cancel: "withdraw" };
      const earliest = earliestFirstDay(backdating, today);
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

/**
 * Why a Worker can't change their own `timeOff` to `span` on `today`: they
 * may not change it at all (`notAllowed`); it would start before the
 * `earliest` day they could have entered it (`tooFarBack`); it adds or
 * moves days of Approved Leave, or gives back days gone
 * (`notGivingBack`); or it changes nothing (`unchanged`). Nothing when
 * they may.
 */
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
