import { MinusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";

import type { Where } from "../index.ts";
import { Composer } from "./composer.tsx";
import { Transcript } from "./transcript.tsx";
import type { Notice, PanelConversation } from "./use-conversation.ts";
import { whereLabel } from "./where.ts";

/**
 * The Assistant's floating window: 380px wide and up to 600px tall, 1rem in
 * from the bottom-right corner, over the App but not modal; below `sm` it
 * fills the screen. Its title bar has the Conversation's title, Minimise
 * (given `onMinimise`) and Close; below sit the transcript, the location
 * chip and the composer. `hidden` keeps it mounted while minimised, so its
 * draft and scroll survive.
 */
export function AssistantPanel({
  conversation,
  replying,
  notice,
  where,
  hidden = false,
  onSend,
  onStop,
  onTryAgain,
  onMinimise,
  onClose,
}: {
  conversation: PanelConversation;
  replying: boolean;
  notice: Notice | undefined;
  where: Where | undefined;
  hidden?: boolean;
  onSend: (text: string) => Promise<boolean> | void;
  onStop: () => void;
  onTryAgain: (replyKey: string) => void;
  onMinimise?: () => void;
  onClose: () => void;
}) {
  return (
    <section
      aria-label="Assistant"
      hidden={hidden}
      className="fixed z-30 flex flex-col overflow-hidden bg-background shadow-2xl max-sm:inset-0 sm:right-4 sm:bottom-4 sm:h-[min(600px,calc(100svh-5rem))] sm:w-[380px] sm:rounded-xl sm:border"
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b px-2">
        <ChatBubbleOvalLeftIcon aria-hidden className="ml-1 size-5" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">
          {conversation.title ?? "Assistant"}
        </h2>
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
      <Transcript
        messages={conversation.messages}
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
        {notice === "replying" && (
          <p className="px-3 pt-2 text-xs text-muted-foreground">
            The Assistant is replying in another tab.
          </p>
        )}
        <Composer onSend={onSend} onStop={onStop} replying={replying} />
      </div>
    </section>
  );
}
