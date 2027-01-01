import { formatDate } from "@poc/ui/lib/date";

import { arrivalLeavesOf } from "./arrivals";
import {
  beforeAndAfterText,
  beforeEarnedText,
  moreThanLeftText,
  toComeText,
} from "./leaves-text";
import type { Leaves } from "./leaves";
import {
  type OccasionAsked,
  type OccasionCounted,
  occasionLeavesOf,
  type OccasionReader,
  sameDateText,
} from "./occasion-figures";
import { type Family, familyNames } from "./policies";
import {
  leftInRollingText,
  overRollingText,
  startsNewText,
  type RollingAsking,
} from "./rolling-asking";
import { countsAgainstNothingText } from "./uncounted";
import { countedText, fromToAmounts } from "./units";

export interface Agreement {
  line: string;
  means?: string;
}

export interface Approving {
  agrees: Agreement[];
  left: string[];
  notes: string[];
  /**
   * Whether some of it is in a Leave year whose figures can't be known yet (ADR
   * 0125), so nobody can say it's within what they have.
   */
  notKnown?: true;
}

const linesOf = (lines: readonly string[]): Agreement[] =>
  lines.map((line) => ({ line }));

export function approvingOf({
  typeName,
  leaves,
  brokenLimits,
  outside,
  carriedUsed,
  uncounted = false,
}: {
  typeName: string;
  leaves: readonly Leaves[] | undefined;
  brokenLimits: readonly string[];
  outside: readonly string[];
  carriedUsed: readonly string[];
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
    ...(leaves?.some(({ notKnownUntil }) => notKnownUntil) && {
      notKnown: true as const,
    }),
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
  agrees: linesOf([
    ...overRollingText(asking, familyNames[family]),
    ...outside,
  ]),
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
      `Left of ${countedText(allowance, unit)}, to take by ${formatDate(window.last)}: ${fromToAmounts(before, before - asking, unit)}`,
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
