import { relativeTime } from "@poc/ui/lib/relative-time";
import { cn } from "@poc/ui/lib/utils";

import type { ConversationSummary } from "../index.ts";
import { useConversationList } from "./use-conversation-list.ts";

/**
 * The Conversations view: the User's Conversations, newest first, each
 * with how long ago it was used. The one on screen is highlighted;
 * choosing one calls `onChoose`.
 */
export function ConversationList({
  currentId,
  onChoose,
}: {
  currentId: string | undefined;
  onChoose: (conversation: ConversationSummary) => void;
}) {
  const list = useConversationList();
  if (list === undefined) {
    return <div aria-busy className="flex-1" />;
  }
  if (list === "failed" || list.conversations.length === 0) {
    return (
      <p
        role={list === "failed" ? "alert" : undefined}
        className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground"
      >
        {list === "failed"
          ? "Your Conversations couldn’t be loaded."
          : "No Conversations yet."}
      </p>
    );
  }
  const now = new Date();
  return (
    <ul className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
      {list.conversations.map((conversation) => (
        <li key={conversation.id}>
          <button
            type="button"
            onClick={() => onChoose(conversation)}
            aria-current={conversation.id === currentId || undefined}
            className={cn(
              "flex w-full cursor-pointer items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
              conversation.id === currentId && "bg-accent font-medium",
            )}
          >
            <span className="flex-1 truncate">{conversation.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {relativeTime(new Date(conversation.updated), now)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
