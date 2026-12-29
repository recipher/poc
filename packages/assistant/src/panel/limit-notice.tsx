import { Button } from "@poc/ui/components/button";

import type { DailyLimit } from "../index.ts";
import { limitReached } from "./use-conversation-list.ts";

const nearFrom = 80;

const localTime = (at: string) =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

export function LimitNotice({
  dailyLimit,
  full,
  onStartNew,
}: {
  dailyLimit: DailyLimit | undefined;
  full: boolean;
  onStartNew: () => void;
}) {
  if (dailyLimit && limitReached(dailyLimit)) {
    return (
      <p className="px-3 pt-2 text-xs text-muted-foreground">
        You’ve reached today’s limit for the Assistant. It resets at{" "}
        {localTime(dailyLimit.resetsAt)}.
      </p>
    );
  }
  if (full) {
    return (
      <div className="flex items-center gap-2 px-3 pt-2 text-xs text-muted-foreground">
        <span className="flex-1">This Conversation is full.</span>
        <Button
          size="xs"
          variant="outline"
          className="cursor-pointer"
          onClick={onStartNew}
        >
          Start a new Conversation
        </Button>
      </div>
    );
  }
  if (dailyLimit && dailyLimit.percentUsed >= nearFrom) {
    return (
      <p className="px-3 pt-2 text-xs text-muted-foreground">
        You’ve used {dailyLimit.percentUsed}% of today’s limit.
      </p>
    );
  }
  return null;
}
