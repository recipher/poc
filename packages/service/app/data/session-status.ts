import { day } from "./day.ts";

/**
 * How a Session stands (ADR 0037): `live`, still going; `signed-out`, ended
 * by a sign-out or an Email change, which sent `Session ended`; or
 * `expired`, ended by Auth0's timeouts. A lost `Session ended` shows as
 * expired.
 */
export type SessionStatus = "live" | "signed-out" | "expired";

/** Auth0's idle timeout: a Session unused this long has ended. */
export const idleTimeout = 3 * day;

/** Auth0's absolute lifetime: a Session this old has ended, used or not. */
export const absoluteLifetime = 7 * day;

export interface SessionTimes {
  started: Date;
  lastViewed: Date;
  ended: Date | null;
}

export function sessionStatus(
  { started, lastViewed, ended }: SessionTimes,
  now: Date,
): SessionStatus {
  if (ended) return "signed-out";
  const idle = now.getTime() - lastViewed.getTime();
  const age = now.getTime() - started.getTime();
  return idle < idleTimeout && age < absoluteLifetime ? "live" : "expired";
}
