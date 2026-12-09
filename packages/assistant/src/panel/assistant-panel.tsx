import {
  ChevronLeftIcon,
  ClockIcon,
  MinusIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { useState } from "react";

import type {
  ConversationList as List,
  ConversationSummary,
  RefusalError,
  Where,
} from "../index.ts";
import { Composer } from "./composer.tsx";
import { ConversationList } from "./conversation-list.tsx";
import { LimitNotice } from "./limit-notice.tsx";
import { Transcript } from "./transcript.tsx";
import type { PanelConversation } from "./use-conversation.ts";
import { limitReached } from "./use-conversation-list.ts";
import { whereLabel } from "./where.ts";

/**
 * The Assistant's floating window: 380px wide and up to 600px tall, 1rem in
 * from the bottom-right corner, over the App but not modal; below `sm` it
 * fills the screen. Its title bar has the Conversation's title,
 * Conversations, New Conversation, Minimise (given `onMinimise`) and Close.
 * `hidden` keeps it mounted while minimised, so its draft, scroll and view
 * survive.
 *
 * It has two views. The Conversation view, where it always opens, has the transcript,
 * the location chip, any limit notice and the composer. The Conversations
 * view lists the User's Conversations, with a back arrow to the Conversation view;
 * choosing one opens it in the Conversation view, and each can be deleted there. The Conversation view stays mounted, hidden, behind
 * the list, so the composer keeps its draft.
 */
export function AssistantPanel({
  conversation,
  replying,
  where,
  list,
  refusal,
  hidden = false,
  draft,
  onDraftChange,
  onSend,
  onStop,
  onTryAgain,
  onOpen,
  onNew,
  onDelete,
  onMinimise,
  onClose,
}: {
  conversation: PanelConversation;
  replying: boolean;
  where: Where | undefined;
  /** The User's Conversations and Daily limit (`useConversationList`). */
  list: List | "failed" | undefined;
  /** Why the last send was refused, if it was. */
  refusal?: RefusalError;
  hidden?: boolean;
  /** The unsent draft in the composer. */
  draft: string;
  onDraftChange: React.Dispatch<React.SetStateAction<string>>;
  onSend: (text: string) => Promise<boolean> | void;
  onStop: () => void;
  onTryAgain: (replyKey: string) => void;
  onOpen: (conversation: ConversationSummary) => void;
  onNew: () => void;
  /** Deletes Conversation `id`: whether it was. */
  onDelete: (id: string) => Promise<boolean>;
  onMinimise?: () => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<"conversation" | "conversations">(
    "conversation",
  );
  const listing = view === "conversations";
  const full = refusal === "conversation-full";
  const dailyLimit = list === "failed" ? undefined : list?.dailyLimit;
  return (
    <section
      aria-label="Assistant"
      hidden={hidden}
      className="fixed z-30 flex flex-col overflow-hidden bg-background shadow-2xl max-sm:inset-0 sm:right-4 sm:bottom-4 sm:h-[min(600px,calc(100svh-5rem))] sm:w-[380px] sm:rounded-xl sm:border"
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b px-2">
        {listing ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            aria-label="Back"
            onClick={() => setView("conversation")}
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
        ) : (
          <ChatBubbleOvalLeftIcon aria-hidden className="ml-1 size-5" />
        )}
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">
          {listing ? "Conversations" : (conversation.title ?? "Assistant")}
        </h2>
        {!listing && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            aria-label="Conversations"
            onClick={() => setView("conversations")}
          >
            <ClockIcon className="size-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="cursor-pointer"
          aria-label="New Conversation"
          onClick={() => {
            onNew();
            setView("conversation");
          }}
        >
          <PlusIcon className="size-4" />
        </Button>
        {onMinimise && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            aria-label="Minimise"
            onClick={onMinimise}
          >
            <MinusIcon className="size-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="cursor-pointer"
          aria-label="Close"
          onClick={onClose}
        >
          <XMarkIcon className="size-4" />
        </Button>
      </div>
      {listing && (
        <ConversationList
          list={list}
          currentId={conversation.id}
          replyingId={replying ? conversation.id : undefined}
          onDelete={({ id }) => onDelete(id)}
          onChoose={(chosen) => {
            if (chosen.id !== conversation.id) onOpen(chosen);
            setView("conversation");
          }}
        />
      )}
      <div hidden={listing} className="flex min-h-0 flex-1 flex-col">
        <Transcript
          messages={conversation.messages}
          loading={conversation.loading}
          onTryAgain={replying ? undefined : onTryAgain}
        />
        <div className="shrink-0 border-t">
          {where && (
            <div className="flex px-3 pt-2">
              <span
                title="Where the Assistant knows you are"
                className="truncate rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {whereLabel(where)}
              </span>
            </div>
          )}
          {refusal === "replying" && (
            <p className="px-3 pt-2 text-xs text-muted-foreground">
              The Assistant is replying in another tab.
            </p>
          )}
          <LimitNotice dailyLimit={dailyLimit} full={full} onStartNew={onNew} />
          <Composer
            text={draft}
            onTextChange={onDraftChange}
            onSend={onSend}
            onStop={onStop}
            replying={replying}
            disabled={full || conversation.loading === true}
            locked={limitReached(dailyLimit)}
          />
        </div>
      </div>
    </section>
  );
}
