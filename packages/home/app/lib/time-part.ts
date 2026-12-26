import type { ManagerSummary, TimeSummary } from "@poc/tools/time-home";

import type { StreamedState } from "../components/streamed";
import type { TimeAnswer } from "./time-summary.server";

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
 * The part of Time's answer that `pick` takes: undefined for none. When it's
 * `unasked`, the answer wasn't asked for what's needed now, so says nothing
 * of it, and the part waits for the next.
 */
export function timePart<T>(
  { answer, waiting, slow }: StreamedState<TimeAnswer>,
  unasked: boolean,
  pick: (summary: TimeSummary) => T | undefined,
): TimePart<T> {
  if (!answer) return { kind: "waiting", slow };
  if (answer.kind === "failed") return { kind: "failed", waiting, slow };
  if (answer.kind === "maintenance") return answer;
  if (unasked) return { kind: "waiting", slow };
  const data = answer.kind === "data" ? pick(answer.data) : undefined;
  return data === undefined ? { kind: "absent" } : { kind: "data", data };
}

/** Whether to show Leave to decide: hidden once there's none. */
export const hasLeaveToDecide = (team: TimePart<ManagerSummary>) =>
  team.kind === "waiting" ||
  (team.kind === "data" && team.data.leaveToDecide.items.length > 0);
