// PROTOTYPE (wayfinder #398): throwaway. Pieces every variant shares: the
// transcript, the composer and its notices, and the list of Conversations.
// Each variant chooses its own layout around them.
import {
  ArrowPathIcon,
  ExclamationTriangleIcon,
  StopIcon,
} from "@heroicons/react/16/solid";
import { ArrowUpIcon, ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import {
  type Conversation,
  type FakeAssistant,
  messageLimit,
  timeAgoShort,
} from "./fake-assistant";

export function Transcript({
  assistant,
  className,
  empty,
}: {
  assistant: FakeAssistant;
  className?: string;
  empty?: React.ReactNode;
}) {
  const { current, retry } = assistant;
  const end = useRef<HTMLDivElement>(null);
  const last = current?.messages.at(-1);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [current?.id, last?.text, last?.status]);

  if (!current) {
    return (
      <div
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground",
          className,
        )}
      >
        {empty ?? (
          <>
            <ChatBubbleOvalLeftIcon className="size-5" />
            <p>Ask the Assistant anything. It knows which App you're in.</p>
          </>
        )}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex flex-1 flex-col gap-4 overflow-y-auto p-4",
        className,
      )}
    >
      {current.messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="flex flex-col items-end gap-1">
            <div className="max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
              {m.text}
            </div>
            {m.at && (
              <span className="text-[11px] text-muted-foreground">{m.at}</span>
            )}
          </div>
        ) : (
          <div key={m.id} className="flex flex-col gap-1 text-sm">
            {m.status === "thinking" ? (
              <Thinking />
            ) : (
              <div className="whitespace-pre-wrap">
                {m.text}
                {m.status === "streaming" && (
                  <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground align-text-bottom" />
                )}
              </div>
            )}
            {m.status === "stopped" && (
              <span className="text-xs text-muted-foreground">Stopped</span>
            )}
            {m.status === "failed" && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-destructive"
              >
                <ExclamationTriangleIcon className="size-4" />
                <span className="flex-1">
                  {m.text
                    ? "The reply stopped part-way."
                    : "The Assistant couldn't reply."}
                </span>
                <Button size="xs" variant="outline" onClick={retry}>
                  <ArrowPathIcon className="size-4" /> Try again
                </Button>
              </div>
            )}
          </div>
        ),
      )}
      <div ref={end} />
    </div>
  );
}

function Thinking() {
  return (
    <div
      className="flex items-center gap-1 py-1"
      aria-label="The Assistant is replying"
    >
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 animate-bounce rounded-full bg-muted-foreground"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </div>
  );
}

/** The notice above the composer, if any, and whether sending is barred. */
function Notice({ assistant }: { assistant: FakeAssistant }) {
  const { blocked, usedPercent, startNew } = assistant;
  if (blocked === "limit") {
    return (
      <p className="px-3 pt-2 text-xs text-muted-foreground">
        You've reached today's limit for the Assistant. It resets at 00:00.
      </p>
    );
  }
  if (blocked === "full") {
    return (
      <div className="flex items-center gap-2 px-3 pt-2 text-xs text-muted-foreground">
        <span className="flex-1">This Conversation is full.</span>
        <Button size="xs" variant="outline" onClick={startNew}>
          Start a new Conversation
        </Button>
      </div>
    );
  }
  if (blocked === "elsewhere") {
    return (
      <p className="px-3 pt-2 text-xs text-muted-foreground">
        The Assistant is replying in another tab.
      </p>
    );
  }
  if (usedPercent >= 80) {
    return (
      <p className="px-3 pt-2 text-xs text-muted-foreground">
        You've used 80% of today's limit.
      </p>
    );
  }
  return null;
}

export function Composer({
  assistant,
  autoFocus,
  placeholder = "Ask the Assistant…",
  className,
}: {
  assistant: FakeAssistant;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState("");
  const { replying, blocked, send, stop } = assistant;
  const over = text.length > messageLimit;
  const canSend = !replying && !blocked && text.trim() !== "" && !over;
  const submit = () => {
    if (!canSend) return;
    send(text.trim());
    setText("");
  };
  return (
    <div className={cn("border-t", className)}>
      <Notice assistant={assistant} />
      <form
        className="flex items-end gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="relative flex-1">
          <textarea
            autoFocus={autoFocus}
            value={text}
            disabled={blocked === "limit"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            placeholder={placeholder}
            className="block field-sizing-content max-h-40 min-h-9 w-full resize-none rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          />
          {text.length > messageLimit * 0.9 && (
            <span
              className={cn(
                "absolute right-2 bottom-1 text-[11px]",
                over ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {text.length}/{messageLimit}
            </span>
          )}
        </div>
        {replying ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={stop}
            aria-label="Stop"
          >
            <StopIcon className="size-4" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            disabled={!canSend}
            aria-label="Send"
          >
            <ArrowUpIcon className="size-5" />
          </Button>
        )}
      </form>
    </div>
  );
}

export function ConversationList({
  assistant,
  onChoose,
  className,
}: {
  assistant: FakeAssistant;
  onChoose?: (conversation: Conversation) => void;
  className?: string;
}) {
  const { conversations, current, select } = assistant;
  return (
    <ul className={cn("flex flex-col gap-0.5 overflow-y-auto p-2", className)}>
      {conversations.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => {
              select(c.id);
              onChoose?.(c);
            }}
            className={cn(
              "flex w-full cursor-pointer items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
              c.id === current?.id && "bg-accent font-medium",
            )}
          >
            <span className="flex-1 truncate">{c.title}</span>
            <span className="text-xs text-muted-foreground">
              {timeAgoShort(c.updatedAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What the Assistant knows of where the User is, as a small chip. */
export function WhereChip({ where }: { where: string }) {
  return (
    <span
      className="truncate rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground"
      title="The Assistant knows you're here"
    >
      {where}
    </span>
  );
}
