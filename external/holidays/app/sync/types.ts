import type { SyncOutcome } from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";

export type { SyncOutcome };

/**
 * Why a Sync run failed: HolidayAPI refused our licence or our quota ran
 * out (`402`, or `429` after its retries), it refused our key (`401`),
 * something else went wrong, or it stopped responding (stuck past 15
 * minutes, marked failed by the next attempt).
 */
export type SyncReason =
  "licence" | "key-refused" | "other" | "stopped-responding";

/**
 * A Country a Sync run failed, and why: HolidayAPI answered with an error
 * even when asked for it alone (`source`), one of its Holidays names a
 * Region HolidayAPI's Countries don't list (`unknown-region`, with the
 * Region's code), or its Holidays couldn't be saved (`save`).
 */
export type SyncFailure =
  | { country: Country; reason: "source" | "save" }
  | { country: Country; reason: "unknown-region"; region: string };
