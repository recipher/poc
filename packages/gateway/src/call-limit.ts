import type { CallCounter } from "./call-counter.ts";
import type { LogLine } from "./log.ts";

/** How many calls a User may make in a minute. */
const callsPerMinute = 60;

const minuteMs = 60_000;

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
  return async (sub) => {
    const now = Date.now();
    const minute = Math.floor(now / minuteMs);
    let calls: number;
    try {
      calls = await countCall(sub, minute);
    } catch (error) {
      log({ event: "call_uncounted", error: (error as Error).name });
      return undefined;
    }
    if (calls <= callsPerMinute) return undefined;
    const seconds = Math.ceil(((minute + 1) * minuteMs - now) / 1000);
    return `This User has made the ${callsPerMinute} calls allowed in a minute, so the call was refused and nothing was looked up. Try again in ${seconds} second${seconds === 1 ? "" : "s"}.`;
  };
}
