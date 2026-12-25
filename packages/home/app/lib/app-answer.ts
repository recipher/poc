/**
 * What became of asking an App for what Home shows of it (ADR 0108):
 *
 * - `data`: its answer.
 * - `maintenance`: it's shut (ADR 0048), with what the operator said, if
 *   anything: `message`, and when it's expected to end, `until`, an ISO 8601
 *   time.
 * - `absent`: there's nothing to ask, or no way to: the App isn't on this
 *   stage, is a deploy behind, or takes no credential from this Session.
 *   Home leaves its part out without a word, since trying again won't help.
 * - `failed`: it didn't answer in time, or not as it should. Trying again
 *   may help.
 */
export type AppAnswer<T> =
  | { kind: "data"; data: T }
  | { kind: "maintenance"; message?: string; until?: string }
  | { kind: "absent" }
  | { kind: "failed" };
