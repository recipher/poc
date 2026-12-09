import { MinusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";

import type { DailyLimit, RefusalError, Where } from "../index.ts";
import { Composer } from "./composer.tsx";
import { LimitNotice } from "./limit-notice.tsx";
import { Transcript } from "./transcript.tsx";
import type { PanelConversation } from "./use-conversation.ts";
import { limitReached } from "./use-daily-limit.ts";
import { whereLabel } from "./where.ts";

/**
 * The Assistant's floating window: 380px wide and up to 600px tall, 1rem in
 * from the bottom-right corner, over the App but not modal; below `sm` it
 * fills the screen. Its title bar has the Conversation's title, Minimise
 * (given `onMinimise`) and Close; below sit the transcript, the location
 * chip, any limit notice and the composer. `hidden` keeps it mounted while
 * minimised, so its draft and scroll survive.
 */
export function AssistantPanel({
  conversation,
  replying,
  where,
  dailyLimit,
  refusal,
  hidden = false,
  onSend,
  onStartNew,
  onMinimise,
  onClose,
}: {
  conversation: PanelConversation;
  replying: boolean;
  where: Where | undefined;
  dailyLimit?: DailyLimit;
  /** Why the last send was refused, if it was. */
  refusal?: RefusalError;
  hidden?: boolean;
  onSend: (text: string) => void;
  onStartNew?: () => void;
  onMinimise?: () => void;
  onClose: () => void;
}) {
  const full = refusal === "conversation-full";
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
      <Transcript messages={conversation.messages} />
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
        <LimitNotice
          dailyLimit={dailyLimit}
          full={full}
          onStartNew={() => onStartNew?.()}
        />
        <Composer
          onSend={onSend}
          disabled={replying || full}
          locked={limitReached(dailyLimit)}
        />
      </div>
    </section>
  );
}
