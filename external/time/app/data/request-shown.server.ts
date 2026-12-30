import { createHash } from "node:crypto";

import type { CountedDay, TimeOffSpan } from "../lib/time-off.ts";

/**
 * What a request is, as an Approver is shown it: a mark that differs once
 * anything they judge it by does, and the one place saying what that is.
 * Its card holds it, a decision sends it back, and `decideTimeOff` compares
 * it with the locked request's (ADR 0126). It holds the days themselves, as
 * a Recount that moves a day without changing the total raises no version.
 */
export function requestShown(
  request: Omit<TimeOffSpan, "lastDay"> & { lastDay: string | null },
  counted: readonly CountedDay[],
): string {
  const judged = [
    request.firstDay,
    request.lastDay,
    request.startsAfternoon,
    request.endsMorning,
    counted.map(({ date, amount, minutes }) => [date, amount, minutes]),
  ];
  return createHash("sha256")
    .update(JSON.stringify(judged))
    .digest("hex")
    .slice(0, 32);
}
