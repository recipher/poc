/**
 * How a Session stands (ADR 0037): `live`, still going; `signed-out`, ended
 * by a sign-out or an Email change, which sent `Session ended`; or
 * `expired`, ended by Auth0's timeouts. A lost `Session ended` shows as
 * expired.
 */
export type SessionStatus = "live" | "signed-out" | "expired";

const day = 24 * 60 * 60 * 1000;

/** Auth0's idle timeout: a Session unused this long has ended. */
export const idleTimeout = 3 * day;

/** Auth0's absolute lifetime: a Session this old has ended, used or not. */
export const absoluteLifetime = 7 * day;

/** What a Session's status is inferred from. */
export interface SessionTimes {
  /** Its start: the time of its first Page view. */
  started: Date;
  /** The time of its last Page view. */
  lastViewed: Date;
  /** When it ended, from its `Session ended`, or null without one. */
  ended: Date | null;
}

/**
 * A Session's status at `now`: signed out once it has a `Session ended`;
 * otherwise live while its last Page view is under the idle timeout old
 * and its first under the absolute lifetime old, and expired after that.
 * Page views are timed by the browser's clock.
 */
export function sessionStatus(
  { started, lastViewed, ended }: SessionTimes,
  now: Date,
): SessionStatus {
  if (ended) return "signed-out";
  const idle = now.getTime() - lastViewed.getTime();
  const age = now.getTime() - started.getTime();
  return idle < idleTimeout && age < absoluteLifetime ? "live" : "expired";
}
