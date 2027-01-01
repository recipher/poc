import {
  ChatBubbleOvalLeftEllipsisIcon,
  ChevronLeftIcon,
  MinusIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import type {
  Confirmable,
  ConversationList as List,
  ConversationSummary,
  RefusalError,
} from "../index.ts";
import { AllowedLinks } from "./allowed-links.ts";
import { Composer } from "./composer.tsx";
import { ConversationList } from "./conversation-list.tsx";
import { LimitNotice } from "./limit-notice.tsx";
import { Transcript } from "./transcript.tsx";
import type { PanelConversation } from "./use-conversation.ts";
import { limitReached } from "./use-conversation-list.ts";

const noLinks: readonly string[] = [];

/**
 * Kept mounted with `hidden` while minimised (and behind the Conversations
 * view) so the composer's draft, scroll position, and view survive.
 */
export function AssistantPanel({
  conversation,
  replying,
  list,
  retryingList,
  onRetryList,
  refusal,
  hidden = false,
  draft,
  onDraftChange,
  onSend,
  onStop,
  onTryAgain,
  onCancelProposal,
  onConfirmProposal,
  onOpen,
  onNew,
  onDelete,
  onMinimise,
  onClose,
}: {
  conversation: PanelConversation;
  replying: boolean;
  list: List | "failed" | undefined;
  retryingList: boolean;
  onRetryList: () => void;
  refusal?: RefusalError;
  hidden?: boolean;
  draft: string;
  onDraftChange: React.Dispatch<React.SetStateAction<string>>;
  onSend: (text: string) => Promise<boolean> | void;
  onStop: () => void;
  onTryAgain: (replyKey: string) => void;
  onCancelProposal: (proposalId: string) => void;
  onConfirmProposal: (proposal: Confirmable) => void;
  onOpen: (conversation: ConversationSummary) => void;
  onNew: () => void;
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
  // Muted while the User has no Conversations, counting the one on screen
  // before the list has caught up with it.
  const noConversations =
    list !== "failed" &&
    list?.conversations.length === 0 &&
    conversation.id === undefined;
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
            aria-label="Back to the Conversation"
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
            className={cn(
              "cursor-pointer",
              noConversations && "text-muted-foreground",
            )}
            aria-label="Conversations"
            onClick={() => setView("conversations")}
          >
            <ChatBubbleOvalLeftEllipsisIcon className="size-4" />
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
          retrying={retryingList}
          onRetry={onRetryList}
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
        <AllowedLinks value={conversation.links ?? noLinks}>
          <Transcript
            messages={conversation.messages}
            loading={conversation.loading}
            onTryAgain={replying ? undefined : onTryAgain}
            onCancelProposal={onCancelProposal}
            onConfirmProposal={onConfirmProposal}
          />
        </AllowedLinks>
        <div className="shrink-0 border-t">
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
