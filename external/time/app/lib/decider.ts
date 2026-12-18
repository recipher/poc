import type { Asker } from "@poc/fga";

/**
 * Who may decide a Worker's time: the User (`decide`), or, for a Worker
 * of their own, someone else (`own`), or neither.
 */
export type Decider = "decide" | "own" | "neither";

/**
 * Whether the User `asker` asks for may manage the time of the Worker
 * with `workerId` (`can_manage_time`), which is what opens their page in
 * Team, and decide it (`can_decide_time`).
 */
export async function timeAccessOf(asker: Asker, workerId: string) {
  const [manages, decides] = await Promise.all([
    asker.check(`worker:${workerId}`, "can_manage_time"),
    asker.check(`worker:${workerId}`, "can_decide_time"),
  ]);
  return { manages, decides };
}

/**
 * Who decides a Worker's time, for a User FGA says `decides` it or not:
 * never the User for a Worker of their `own`, whatever FGA answers
 * (ADR 0071).
 */
export const deciderOf = (
  { decides }: { decides: boolean },
  own: boolean,
): Decider => (own ? "own" : decides ? "decide" : "neither");
