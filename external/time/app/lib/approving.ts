import { arrivalLeavesOf } from "./arrivals";
import {
  beforeAndAfterText,
  beforeEarnedText,
  moreThanLeftText,
  toComeText,
} from "./leaves-text";
import type { Leaves } from "./leaves";
import { shortDayText } from "./days";
import {
  type OccasionAsked,
  type OccasionCounted,
  occasionLeavesOf,
  type OccasionReader,
  sameDateText,
} from "./occasion-figures";
import type { Family } from "./policies";
import {
  leftInRollingText,
  overRollingText,
  startsNewText,
  type RollingAsking,
} from "./rolling-asking";
import { countsAgainstNothingText } from "./uncounted";
import { countedText, fromToAmounts } from "./units";

/** One thing approving a request agrees to. */
export interface Agreement {
  /** What it is, in words. */
  line: string;
  /** What approving it is, where that needs saying beside the line. */
  means?: string;
}

/**
 * What a request's card says in its one box, whatever way its Type counts:
 * everything approving agrees to, none being within what the Worker has;
 * what's `left` before and after; and `notes` nothing hangs on. Each way of
 * counting gives its own.
 */
export interface Approving {
  agrees: Agreement[];
  left: string[];
  notes: string[];
}

const linesOf = (lines: readonly string[]): Agreement[] =>
  lines.map((line) => ({ line }));

/**
 * Approving a request that counts per Leave year, or of a Type that
 * doesn't count (`leaves` undefined): days before they're earned, more than
 * is left, the Limits its Block breaks and its days `outside` the Worker's
 * employment, with what's still to come of a Leave year and the carried
 * days it uses as notes. One left `uncounted`, its Type now counting per
 * Occasion, agrees to that.
 */
export function approvingOf({
  typeName,
  leaves,
  brokenLimits,
  outside,
  carriedUsed,
  uncounted = false,
}: {
  typeName: string;
  /** What it leaves of each Balance, the request counted already. */
  leaves: readonly Leaves[] | undefined;
  brokenLimits: readonly string[];
  outside: readonly string[];
  carriedUsed: readonly string[];
  /** Whether its Type counts per Occasion, and it's for none. */
  uncounted?: boolean;
}): Approving {
  return {
    agrees: [
      ...beforeEarnedText(typeName, leaves ?? []).map((line) => ({
        line,
        means: "approving it is the agreement to take it early",
      })),
      ...linesOf([
        ...moreThanLeftText(typeName, leaves ?? []),
        ...brokenLimits,
        ...(uncounted ? [countsAgainstNothingText] : []),
        ...outside,
      ]),
    ],
    left: beforeAndAfterText(leaves ?? []),
    notes: leaves
      ? [...toComeText(typeName, leaves), ...carriedUsed]
      : uncounted
        ? []
        : [`${typeName} doesn’t count against an Entitlement.`],
  };
}

/**
 * Approving a request of a Type counted per Rolling period, `asking` what
 * it does to them (`askingInRolling`): its own days over, other leave it
 * would put over, named as its Type's `family` is, and its days `outside`
 * the Worker's employment. A forward one it starts is a note.
 */
export const approvingInRolling = ({
  asking,
  family,
  outside,
}: {
  asking: RollingAsking;
  family: Family;
  outside: readonly string[];
}): Approving => ({
  agrees: linesOf([...overRollingText(asking, family), ...outside]),
  left: leftInRollingText(asking),
  notes: startsNewText(asking),
});

/**
 * Approving a request for an Arrival: more than its Allowance or Blocks, and
 * days `outside` its Window or the Worker's employment.
 */
export function approvingForArrival({
  outside,
  ...asked
}: Parameters<typeof arrivalLeavesOf>[0] & {
  outside: readonly string[];
}): Approving {
  const { leaves, warnings } = arrivalLeavesOf(asked);
  const { unit, allowance, counted, asking, window } = asked;
  const agrees = linesOf([...warnings, ...outside]);
  if (allowance === null) return { agrees, left: [], notes: leaves };
  const before = allowance - counted;
  return {
    agrees,
    left: [
      `Left of ${countedText(allowance, unit)}, to take by ${shortDayText(window.last)}: ${fromToAmounts(before, before - asking, unit)}`,
    ],
    notes: [],
  };
}

/**
 * Approving a request for an Occasion that asks for `asked`, `occasion`
 * counting everything but that: more than is given for it, days past its
 * Deadline, more Blocks than usual, that there's another of its Type with
 * the same date, and Case (`sameAgain`), and days `outside` the Worker's
 * employment. One that takes no more says so in place of what's left. What
 * they have of the Type that counts against nothing (`uncounted`, in words)
 * is a note, as approving this changes nothing of it.
 */
export function approvingForOccasion({
  occasion,
  asked,
  worker,
  sameAgain,
  uncounted = [],
  outside,
}: {
  occasion: OccasionCounted;
  asked: OccasionAsked;
  worker: OccasionReader;
  sameAgain: boolean;
  uncounted?: readonly string[];
  outside: readonly string[];
}): Approving {
  const { before, after, leaves, warnings } = occasionLeavesOf(
    occasion,
    asked,
    worker,
  );
  const agrees = linesOf([
    ...warnings,
    ...(sameAgain ? [sameDateText] : []),
    ...outside,
  ]);
  if (occasion.takesNoMore) {
    return {
      agrees,
      left: [],
      notes: ["No more can be taken after this.", ...uncounted],
    };
  }
  return before.left === null || after.left === null
    ? { agrees, left: [], notes: [...leaves, ...uncounted] }
    : {
        agrees,
        left: [`Left: ${fromToAmounts(before.left, after.left, after.unit)}`],
        notes: [...uncounted],
      };
}
