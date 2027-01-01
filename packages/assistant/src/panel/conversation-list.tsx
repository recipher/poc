import { TrashIcon } from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { Moment } from "@poc/ui/components/moment";
import { Skeleton } from "@poc/ui/components/skeleton";
import { toastSuccess } from "@poc/ui/components/sonner";
import type { Noun } from "@poc/ui/lib/noun";
import { cn } from "@poc/ui/lib/utils";
import { ConfirmDialog } from "@poc/ui/patterns/confirm-dialog";
import { CouldntLoad, NothingYet } from "@poc/ui/patterns/empty-state";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { useId, useState } from "react";

import {
  conversationDays,
  type ConversationList as List,
  type ConversationSummary,
} from "../index.ts";

const noun: Noun = {
  one: "Conversation",
  many: "Conversations",
  a: "a",
  it: "it",
};

export function ConversationList({
  list,
  retrying,
  onRetry,
  currentId,
  replyingId,
  onChoose,
  onDelete,
}: {
  list: List | "failed" | undefined;
  retrying: boolean;
  onRetry: () => void;
  currentId: string | undefined;
  replyingId?: string;
  onChoose: (conversation: ConversationSummary) => void;
  onDelete: (conversation: ConversationSummary) => Promise<boolean>;
}) {
  return (
    // Takes focus once the button that had it has gone.
    <div tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
      <WhileLoading
        loading={list === undefined}
        label={noun.many}
        placeholder={list === undefined ? <GreyRows /> : undefined}
        className="flex min-h-0 flex-1 flex-col"
      >
        {list === "failed" ? (
          <CouldntLoad noun={noun} retrying={retrying} onRetry={onRetry} />
        ) : (
          list && (
            <>
              {list.conversations.length === 0 ? (
                <div className="flex-1">
                  <NothingYet icon={ChatBubbleOvalLeftIcon} noun={noun} />
                </div>
              ) : (
                <ul className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
                  {list.conversations.map((conversation) => (
                    <li
                      key={conversation.id}
                      className="flex items-center gap-1"
                    >
                      <Row
                        conversation={conversation}
                        current={conversation.id === currentId}
                        deletable={list.deletable}
                        replying={
                          conversation.id === replyingId ||
                          conversation.id === list.replyingId
                        }
                        onChoose={() => onChoose(conversation)}
                        onDelete={() => onDelete(conversation)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              <p className="px-4 py-2 text-xs text-muted-foreground">
                Conversations are deleted {conversationDays} days after their
                last message.
              </p>
            </>
          )
        )}
      </WhileLoading>
    </div>
  );
}

/** In the shape of the rows, until they've loaded. */
function GreyRows() {
  return (
    <div className="flex flex-col gap-3 p-4">
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-5" />
      ))}
    </div>
  );
}

function Row({
  conversation,
  current,
  deletable,
  replying,
  onChoose,
  onDelete,
}: {
  conversation: ConversationSummary;
  current: boolean;
  deletable: boolean;
  replying: boolean;
  onChoose: () => void;
  onDelete: () => Promise<boolean>;
}) {
  const titleId = useId();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setDeleting(true);
    const deleted = await onDelete();
    setFailed(!deleted);
    setDeleting(false);
    if (deleted) toastSuccess("Deleted the Conversation");
  }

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
        <Moment
          at={conversation.updated}
          show="ago"
          className="shrink-0 text-xs text-muted-foreground"
        />
      </button>
      {deletable && (
        <ConfirmDialog
          trigger={
            <Button
              variant="ghost"
              size="icon-xs"
              className="cursor-pointer text-muted-foreground"
              aria-label="Delete Conversation"
              aria-describedby={titleId}
              title={
                replying ? "Replying: delete it once it’s done" : undefined
              }
              disabled={replying}
            >
              <TrashIcon className="size-4" />
            </Button>
          }
          verb="Delete"
          record={`“${conversation.title}”`}
          text={<p>It goes for good. You can’t undo this.</p>}
          irreversible
          running={deleting}
          error={failed && "Couldn’t delete the Conversation. Try again."}
          renderForm={(props) => (
            <form
              {...props}
              onSubmit={(event) => {
                event.preventDefault();
                void remove();
              }}
            />
          )}
        />
      )}
    </>
  );
}
