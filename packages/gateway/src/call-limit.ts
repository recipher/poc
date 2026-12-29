import type { CallCounter, CountKind } from "./call-counter.ts";
import type { LogLine } from "./log.ts";

const callsPerMinute = 60;
const requestsPerMinute = 120;
const minuteMs = 60_000;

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
 * Fails open when counting fails: the limit guards App load, not
 * authorization (FGA has already answered), and Lambda concurrency still
 * bounds load. Never rejects.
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
