import { arrivalLeavesOf } from "./arrivals";
import {
  beforeAndAfterText,
  beforeEarnedText,
  type Leaves,
  moreThanLeftText,
} from "./balances";
import { shortDayText } from "./days";
import { rollingLengthText, type RollingSetting } from "./policies";
import type { RollingLeave } from "./rolling-periods";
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
 * counting gives its own. `unweighed`, it hasn't been held against what the
 * Worker has, so having nothing to agree to doesn't say it's within that.
 */
export interface Approving {
  agrees: Agreement[];
  left: string[];
  notes: string[];
  unweighed?: true;
}

const linesOf = (lines: readonly string[]): Agreement[] =>
  lines.map((line) => ({ line }));

/**
 * Approving a request that counts per Leave year, or of a Type that
 * doesn't count (`leaves` undefined): days before they're earned, more than
 * is left, the Limits its Block breaks and its days `outside` the Worker's
 * employment, with the carried days it uses as notes.
 */
export function approvingOf({
  typeName,
  leaves,
  brokenLimits,
  outside,
  carriedUsed,
}: {
  typeName: string;
  /** What it leaves of each Balance, the request counted already. */
  leaves: readonly Leaves[] | undefined;
  brokenLimits: readonly string[];
  outside: readonly string[];
  carriedUsed: readonly string[];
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
        ...outside,
      ]),
    ],
    left: beforeAndAfterText(leaves ?? []),
    notes: leaves
      ? [...carriedUsed]
      : [`${typeName} doesn’t count against an Entitlement.`],
  };
}

/**
 * Approving a request of a Type counted per Rolling period, `leave` what
 * it comes to with the request's days, on `dates`, counted already: more
 * than one of those days' periods gives, its own days over or leave booked
 * after them, and its days `outside` the Worker's employment.
 */
export function approvingInRolling({
  leave,
  length,
  dates,
  outside,
}: {
  leave: RollingLeave;
  length: RollingSetting["length"];
  dates: readonly string[];
  outside: readonly string[];
}): Approving {
  const least = dates
    .map((date) => leave.balanceOn(date))
    .sort((a, b) => a.left - b.left)[0];
  return {
    agrees: linesOf([
      ...(least && least.left < 0
        ? [
            `${countedText(least.left, leave.unit)} more than the ${countedText(least.entitlement, leave.unit)} given in any ${rollingLengthText(length)}.`,
          ]
        : []),
      ...outside,
    ]),
    left: [],
    notes: [],
  };
}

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
 * Approving a request for an Occasion, on `date`: it counts against what
 * that gives alone, never a Balance. Its days `outside` the Worker's
 * employment are agreed to.
 */
export const approvingForOccasion = ({
  date,
  outside,
}: {
  date: string;
  outside: readonly string[];
}): Approving => ({
  agrees: linesOf(outside),
  left: [],
  notes: [
    `For what happens or began on ${shortDayText(date)}, and counted against that alone.`,
  ],
  unweighed: true,
});
