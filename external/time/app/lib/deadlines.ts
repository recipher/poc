/**
 * An Occasion's Deadline (ADR 0103) and the most Blocks leave is usually
 * taken in, as a Policy sets them and the pages say them. Pure and
 * client-safe.
 */
import type { WindowCloseUnit } from "./policies.ts";

/** What a Deadline is by: the leave's start, or its finish. */
export const deadlineKinds = ["start", "finish"] as const;

/** What a Deadline is by: the leave's start, or its finish. */
export type DeadlineKind = (typeof deadlineKinds)[number];

/**
 * An Occasion's Deadline: to start by, or to finish by, so many weeks,
 * months or years from its date, that date the first day of them. As long
 * as a Window may stay open at most (`mostWindowClose`).
 */
export interface Deadline {
  by: DeadlineKind;
  count: number;
  unit: WindowCloseUnit;
}

/** A Deadline as a row's three columns hold it, all `null` for none. */
export const deadlineFrom = (
  by: DeadlineKind | null,
  count: number | null,
  unit: WindowCloseUnit | null,
): Deadline | null =>
  by === null || count === null || unit === null ? null : { by, count, unit };

/** Days, weeks, months or years as the pages say them: "1 year", "18 months". */
export const lengthText = ({
  count,
  unit,
}: {
  count: number;
  unit: "days" | WindowCloseUnit;
}) => `${count} ${count === 1 ? unit.slice(0, -1) : unit}`;

/** The most Blocks, as a cell says it: "up to 2 Blocks", "any number of Blocks". */
export const blocksText = ({ mostBlocks }: { mostBlocks: number | null }) =>
  mostBlocks === null
    ? "any number of Blocks"
    : `up to ${mostBlocks} ${mostBlocks === 1 ? "Block" : "Blocks"}`;

/** A Deadline, as the pages say it: "start within 4 weeks". */
export const deadlineText = (deadline: Deadline) =>
  `${deadline.by} within ${lengthText(deadline)}`;

/**
 * An Occasion's Deadline and most Blocks, a phrase for each it has:
 * "finish within 56 weeks", "up to 2 Blocks".
 */
export const deadlineAndBlocksText = ({
  deadline,
  mostBlocks,
}: {
  deadline: Deadline | null;
  mostBlocks: number | null;
}) => [
  ...(deadline ? [deadlineText(deadline)] : []),
  ...(mostBlocks === null ? [] : [blocksText({ mostBlocks })]),
];
