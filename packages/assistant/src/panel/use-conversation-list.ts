import { useEffect, useState } from "react";

import { assistantPaths, type ConversationList } from "../index.ts";

/**
 * The User's Conversations, newest first, fetched afresh on mount: the
 * route's whole `ConversationList`, or `undefined` while it loads, or
 * `"failed"`.
 */
export function useConversationList(): ConversationList | "failed" | undefined {
  const [list, setList] = useState<ConversationList | "failed">();
  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const response = await fetch(assistantPaths.conversations);
        if (!response.ok) throw new Error(`${response.status}`);
        const loaded = (await response.json()) as ConversationList;
        if (current) setList(loaded);
      } catch (error) {
        console.warn("The Assistant's Conversations didn't load:", error);
        if (current) setList("failed");
      }
    })();
    return () => {
      current = false;
    };
  }, []);
  return list;
}
