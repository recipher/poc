import { useCallback, useEffect, useState } from "react";

import {
  assistantPaths,
  type ConversationList,
  type DailyLimit,
} from "../index.ts";

/**
 * The route's whole `ConversationList`: the User's Conversations, newest
 * first, and their Daily limit. One fetch serves the Conversations view
 * and the limit notices: it's made when the panel opens, and again after
 * each send, once its reply has ended (or it was refused), so the reply
 * just counted shows. `undefined` until the first answer, or `"failed"` if
 * the route fails before one; a later failure keeps the last answer.
 * `drop` takes a deleted Conversation out of it.
 */
export function useConversationList(
  open: boolean,
  replying: boolean,
): {
  list: ConversationList | "failed" | undefined;
  drop: (id: string) => void;
} {
  const [list, setList] = useState<ConversationList | "failed">();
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
      }
    })();
    return () => {
      current = false;
    };
  }, [open, replying]);

  return { list, drop };
}

/** Whether the Daily limit is spent, so nothing can be sent until it resets. */
export const limitReached = (dailyLimit: DailyLimit | undefined) =>
  (dailyLimit?.percentUsed ?? 0) >= 100;
