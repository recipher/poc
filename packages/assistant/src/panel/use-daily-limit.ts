import { useEffect, useState } from "react";

import { assistantPaths, type DailyLimit } from "../index.ts";

/**
 * How much of the User's Daily limit is used, fetched when the panel opens
 * and again after each send, once its reply has ended (or it was refused),
 * so the reply just counted shows. Unknown until the first answer, or if
 * the route fails: then the panel shows no limit notice.
 */
export function useDailyLimit(
  open: boolean,
  replying: boolean,
): DailyLimit | undefined {
  const [dailyLimit, setDailyLimit] = useState<DailyLimit>();

  useEffect(() => {
    if (!open || replying) return;
    let current = true;
    fetch(assistantPaths.dailyLimit, {
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.ok) return;
        const fetched = (await response.json()) as DailyLimit;
        if (current) setDailyLimit(fetched);
      })
      .catch(() => {
        // Without it the panel shows no limit notice; a send still refuses.
      });
    return () => {
      current = false;
    };
  }, [open, replying]);

  return dailyLimit;
}

/** Whether the Daily limit is spent, so nothing can be sent until it resets. */
export const limitReached = (dailyLimit: DailyLimit | undefined) =>
  (dailyLimit?.percentUsed ?? 0) >= 100;
