import { useCallback, useEffect, useState } from "react";

import {
  assistantPaths,
  type ConversationList,
  type DailyLimit,
} from "../index.ts";

export function useConversationList(
  open: boolean,
  replying: boolean,
): {
  list: ConversationList | "failed" | undefined;
  drop: (id: string) => void;
  retrying: boolean;
  retry: () => void;
} {
  const [list, setList] = useState<ConversationList | "failed">();
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const retry = useCallback(() => {
    setRetrying(true);
    setAttempt((last) => last + 1);
  }, []);
  const drop = useCallback((id: string) => {
    setList((last) =>
      typeof last === "object"
        ? {
            ...last,
            conversations: last.conversations.filter(
              (conversation) => conversation.id !== id,
            ),
          }
        : last,
    );
  }, []);

  useEffect(() => {
    if (!open || replying) return;
    let current = true;
    void (async () => {
      try {
        const response = await fetch(assistantPaths.conversations, {
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(`${response.status}`);
        const loaded = (await response.json()) as ConversationList;
        if (current) setList(loaded);
      } catch (error) {
        console.warn("The Assistant's Conversations didn't load:", error);
        if (current) setList((last) => last ?? "failed");
      } finally {
        if (current) setRetrying(false);
      }
    })();
    return () => {
      current = false;
    };
  }, [open, replying, attempt]);

  return { list, drop, retrying, retry };
}

export const limitReached = (dailyLimit: DailyLimit | undefined) =>
  (dailyLimit?.percentUsed ?? 0) >= 100;
