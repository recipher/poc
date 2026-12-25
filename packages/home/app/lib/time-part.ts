import type { StreamedState } from "../components/streamed";
import type { ManagerSummary, TimeSummary } from "./time-summary.server";

/** What a section shows of its part of Time's answer. */
export type TimePart<T> =
  | { kind: "data"; data: T }
  /** The first answer, or the first for this Account, is on its way. */
  | { kind: "waiting"; slow: boolean }
  | { kind: "maintenance"; message?: string; until?: string }
  /** With whether it's being asked again. */
  | { kind: "failed"; waiting: boolean; slow: boolean }
  /** Nothing, without a word: Time has none for this User, or can't say. */
  | { kind: "absent" };

/**
 * The part of Time's answer that `pick` takes: undefined for none, and
 * `"waiting"` for one that's about something else, until the next comes.
 */
export function timePart<T>(
  { answer, waiting, slow }: StreamedState<TimeSummary>,
  pick: (summary: TimeSummary) => T | "waiting" | undefined,
): TimePart<T> {
  if (!answer) return { kind: "waiting", slow };
  if (answer.kind === "failed") return { kind: "failed", waiting, slow };
  if (answer.kind !== "data") return answer;
  const data = pick(answer.data);
  if (data === undefined) return { kind: "absent" };
  return data === "waiting"
    ? { kind: "waiting", slow }
    : { kind: "data", data };
}

/** Whether to show Leave to decide: hidden once there's none. */
export const hasLeaveToDecide = (team: TimePart<ManagerSummary>) =>
  team.kind === "waiting" ||
  (team.kind === "data" && team.data.leaveToDecide.items.length > 0);
