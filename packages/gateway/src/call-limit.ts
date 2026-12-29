import type { CallCounter, CountKind } from "./call-counter.ts";
import type { LogLine } from "./log.ts";

/** How many calls a User may make in a minute. */
const callsPerMinute = 60;

/** How many authenticated requests a User may make in a minute. */
const requestsPerMinute = 120;

const minuteMs = 60_000;

/**
 * Counts a User's activity in the current clock minute, returning the whole
 * seconds until the next minute if `limit` is exceeded, or undefined when
 * allowed or when counting fails (fail-open). Never rejects.
 */
function minuteLimit({
  countCall,
  log,
  kind,
  limit,
  uncounted,
}: {
  countCall: CallCounter;
  log: (line: LogLine) => void;
  kind: CountKind;
  limit: number;
  uncounted: "call_uncounted" | "request_uncounted";
}): (sub: string) => Promise<number | undefined> {
  return async (sub) => {
    const now = Date.now();
    const minute = Math.floor(now / minuteMs);
    let count: number;
    try {
      count = await countCall(sub, minute, kind);
    } catch (error) {
      log({ event: uncounted, error: (error as Error).name });
      return undefined;
    }
    if (count <= limit) return undefined;
    return Math.ceil(((minute + 1) * minuteMs - now) / 1000);
  };
}

/**
 * Counts a User's call, and gives what the External agent is told if it's
 * one too many, or undefined if it may go on. Minutes are the clock's, the
 * same for every server.
 *
 * A call that can't be counted goes on. The limit guards how busy the Apps
 * are, not what anyone may see, which FGA has answered by now, and the
 * function's own concurrency still holds. Never rejects.
 */
export function callLimit({
  countCall,
  log,
}: {
  countCall: CallCounter;
  log: (line: LogLine) => void;
}): (sub: string) => Promise<string | undefined> {
  const check = minuteLimit({
    countCall,
    log,
    kind: "calls",
    limit: callsPerMinute,
    uncounted: "call_uncounted",
  });
  return async (sub) => {
    const seconds = await check(sub);
    if (seconds === undefined) return undefined;
    return `This User has made the ${callsPerMinute} calls allowed in a minute, so the call was refused and nothing was looked up. Try again in ${seconds} second${seconds === 1 ? "" : "s"}.`;
  };
}

/**
 * Counts a User's authenticated request before MCP dispatch, and gives the
 * retry delay and plain-text explanation if it exceeds the limit, or
 * undefined if it may go on. Fails open when counting fails. Never rejects.
 */
export function requestLimit({
  countCall,
  log,
}: {
  countCall: CallCounter;
  log: (line: LogLine) => void;
}): (sub: string) => Promise<{ seconds: number; message: string } | undefined> {
  const check = minuteLimit({
    countCall,
    log,
    kind: "requests",
    limit: requestsPerMinute,
    uncounted: "request_uncounted",
  });
  return async (sub) => {
    const seconds = await check(sub);
    if (seconds === undefined) return undefined;
    return {
      seconds,
      message: `This User has made the ${requestsPerMinute} requests allowed in a minute. Try again in ${seconds} second${seconds === 1 ? "" : "s"}.`,
    };
  };
}
