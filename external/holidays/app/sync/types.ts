import type { SyncFinishedDetail, SyncOutcome } from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";

export type { SyncOutcome };

/**
 * What a Sync run did to the Holidays, its four counts, as `Sync finished`
 * announces them: added, updated, dropped, and kept as changed by hand.
 */
export type RunCounts = SyncFinishedDetail["counts"];

/**
 * Why a Sync run failed: HolidayAPI rejected our licence or our quota ran
 * out (`402`, or `429` after its retries), it refused our key (`401`),
 * something else went wrong, or it stopped responding (stuck past 15
 * minutes, marked failed by the next attempt).
 */
export type SyncReason =
  "licence" | "key-refused" | "other" | "stopped-responding";

/** Why HolidayAPI stops a run, as opposed to a failed Country. */
export const stoppedReasons = ["licence", "key-refused"] as const;

/** Why HolidayAPI stopped a run: it refused our licence (or quota), or key. */
export type StoppedReason = (typeof stoppedReasons)[number] & SyncReason;

/** Whether HolidayAPI stopped a run that failed for `reason`. */
export function isStoppedReason(
  reason: SyncReason | null,
): reason is StoppedReason {
  return (stoppedReasons as readonly (SyncReason | null)[]).includes(reason);
}

/**
 * A Country a Sync run failed, and why: HolidayAPI answered with an error
 * even when asked for it alone (`source`), one of its Holidays names a
 * Region HolidayAPI's Countries don't list (`unknown-region`, with the
 * Region's code), or its Holidays couldn't be saved (`save`).
 */
export type SyncFailure =
  | { country: Country; reason: "source" | "save" }
  | { country: Country; reason: "unknown-region"; region: string };
