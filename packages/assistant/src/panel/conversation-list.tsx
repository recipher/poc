import { TrashIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { relativeTime } from "@poc/ui/lib/relative-time";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import {
  conversationDays,
  type ConversationList as List,
  type ConversationSummary,
} from "../index.ts";

/**
 * The Conversations view: the User's Conversations, newest first, each
 * with how long ago it was used. The one on screen is highlighted;
 * choosing one calls `onChoose`. A muted line at its foot says how long
 * they're kept, whether or not there are any.
 *
 * Each row has a trash icon that asks to confirm, then calls `onDelete`,
 * which takes the row out of `list` once it's deleted. It's disabled on the Conversation
 * replying (`replyingId`, or the server's), and hidden where the list says
 * the Session may not delete, during an Impersonation.
 */
export function ConversationList({
  list,
  currentId,
  replyingId,
  onChoose,
  onDelete,
}: {
  /** What `useConversationList` fetched: none yet, or `"failed"`. */
  list: List | "failed" | undefined;
  currentId: string | undefined;
  /** The Conversation this panel is replying to, if any. */
  replyingId?: string;
  onChoose: (conversation: ConversationSummary) => void;
  /** Deletes a Conversation: whether it was. */
  onDelete: (conversation: ConversationSummary) => Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState<string>();
  const [failed, setFailed] = useState(false);
  if (list === undefined) {
    return <div aria-busy className="flex-1" />;
  }
  if (list === "failed") {
    return (
      <p
        role="alert"
        className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground"
      >
        Your Conversations couldn’t be loaded.
      </p>
    );
  }
  const { conversations } = list;
  const now = new Date();

  async function remove(conversation: ConversationSummary) {
    setConfirming(undefined);
    setFailed(false);
    if (!(await onDelete(conversation))) setFailed(true);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {failed && (
        <p role="alert" className="px-3 pt-2 text-xs text-destructive">
          The Conversation couldn’t be deleted.
        </p>
      )}
      {conversations.length === 0 ? (
        <p className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
          No Conversations yet.
        </p>
      ) : (
        <ul className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
          {conversations.map((conversation) => (
            <li key={conversation.id} className="flex items-center gap-1">
              {confirming === conversation.id ? (
                <>
                  <span className="flex-1 truncate px-2 py-1.5 text-sm">
                    Delete for good?
                  </span>
                  <Button
                    variant="destructive"
                    size="xs"
                    className="cursor-pointer"
                    onClick={() => void remove(conversation)}
                  >
                    Delete
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    className="cursor-pointer"
                    onClick={() => setConfirming(undefined)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <Row
                  conversation={conversation}
                  current={conversation.id === currentId}
                  updated={relativeTime(new Date(conversation.updated), now)}
                  deletable={list.deletable}
                  replying={
                    conversation.id === replyingId ||
                    conversation.id === list.replyingId
                  }
                  onChoose={() => onChoose(conversation)}
                  onDelete={() => setConfirming(conversation.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="px-4 py-2 text-xs text-muted-foreground">
        Conversations are deleted {conversationDays} days after their last
        message.
      </p>
    </div>
  );
}

function Row({
  conversation,
  current,
  updated,
  deletable,
  replying,
  onChoose,
  onDelete,
}: {
  conversation: ConversationSummary;
  current: boolean;
  updated: string;
  deletable: boolean;
  replying: boolean;
  onChoose: () => void;
  onDelete: () => void;
}) {
  const titleId = useId();
  return (
    <>
      <button
        type="button"
        onClick={onChoose}
        aria-current={current || undefined}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
          current && "bg-accent font-medium",
        )}
      >
        <span id={titleId} className="flex-1 truncate">
          {conversation.title}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {updated}
        </span>
      </button>
      {deletable && (
        <Button
          variant="ghost"
          size="icon-xs"
          className="cursor-pointer text-muted-foreground"
          aria-label="Delete Conversation"
          aria-describedby={titleId}
          title={replying ? "Replying: delete it once it’s done" : undefined}
          disabled={replying}
          onClick={onDelete}
        >
          <TrashIcon className="size-4" />
        </Button>
      )}
    </>
  );
}
