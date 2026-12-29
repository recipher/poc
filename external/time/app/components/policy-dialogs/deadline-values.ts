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

export interface TypedDeadline {
  by: DeadlineKind | "none";
  count: string;
  unit: WindowCloseUnit;
  blocksLimited: boolean;
  blocks: string;
}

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

const wholeOf = (typed: string, most: number) => {
  const number = Number(typed);
  return Number.isInteger(number) && number >= 1 && number <= most
    ? number
    : null;
};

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
