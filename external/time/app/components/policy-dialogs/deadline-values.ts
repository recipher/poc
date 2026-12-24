import {
  type Deadline,
  type DeadlineKind,
  deadlineKinds,
} from "../../lib/deadlines";
import {
  mostBlocksLimit,
  mostWindowClose,
  type OccasionAmount,
  type WindowCloseUnit,
  windowCloseUnits,
} from "../../lib/policies";

/** A Deadline and most Blocks as they're typed. */
export interface TypedDeadline {
  by: DeadlineKind | "none";
  count: string;
  unit: WindowCloseUnit;
  blocksLimited: boolean;
  blocks: string;
}

/**
 * What `values`, as the action refused them, or else `initial` starts the
 * fields with: 4 weeks and 1 Block where there's none yet.
 */
export function typedDeadlineOf(
  values: Record<string, string> | undefined,
  { deadline, mostBlocks }: Pick<OccasionAmount, "deadline" | "mostBlocks">,
): TypedDeadline {
  const by = values
    ? deadlineKinds.find((kind) => kind === values.deadlineBy)
    : deadline?.by;
  return {
    by: by ?? "none",
    count: values?.deadlineCount ?? String(deadline?.count ?? 4),
    unit:
      windowCloseUnits.find((unit) => unit === values?.deadlineUnit) ??
      deadline?.unit ??
      "weeks",
    blocksLimited: values
      ? values.blocksLimited !== undefined
      : mostBlocks !== null,
    blocks: values?.mostBlocks ?? String(mostBlocks ?? 1),
  };
}

/** `typed` as a whole number from 1 to `most`, or `null`. */
const wholeOf = (typed: string, most: number) => {
  const number = Number(typed);
  return Number.isInteger(number) && number >= 1 && number <= most
    ? number
    : null;
};

/** The Deadline and most Blocks typed, each `null` until it's a whole one. */
export function deadlineTyped({
  by,
  count,
  unit,
  blocksLimited,
  blocks,
}: TypedDeadline): { deadline: Deadline | null; mostBlocks: number | null } {
  const length = wholeOf(count, mostWindowClose[unit]);
  return {
    deadline:
      by === "none" || length === null ? null : { by, count: length, unit },
    mostBlocks: blocksLimited ? wholeOf(blocks, mostBlocksLimit) : null,
  };
}
