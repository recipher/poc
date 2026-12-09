import {
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { useEffect, useRef } from "react";

import { loadMarkdown, ReplyText } from "./reply-text.tsx";
import type { PanelMessage } from "./use-conversation.ts";
import { whereLabel } from "./where.ts";

/**
 * The Conversation's messages, scrolled to the newest. Each User message is
 * labelled with where it was sent from, and shown as the plain text typed.
 * A reply shows bouncing dots until its first text, then its text as
 * Markdown, with a cursor after its last block while it streams; one in
 * flight on the server, in a Conversation opened mid-reply, shows the dots
 * and "Replying…" until it lands. A stopped
 * reply is labelled so; a failed or timed-out one has an alert, and the
 * last one Try again (`onTryAgain`, unless a reply is running). With no
 * messages it says what the Assistant is, unless they're `loading`.
 */
export function Transcript({
  messages,
  loading = false,
  onTryAgain,
}: {
  messages: PanelMessage[];
  loading?: boolean;
  onTryAgain?: (replyKey: string) => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The panel's first opening loads the Markdown renderer.
    void loadMarkdown();
  }, []);
  const last = messages.at(-1);
  const lastText = last?.text;
  const lastStatus = last?.role === "assistant" ? last.status : undefined;
  useEffect(() => {
    // jsdom has no scrollIntoView.
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, lastText, lastStatus]);

  if (messages.length === 0) {
    if (loading) return <div aria-busy className="flex-1" />;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
        <ChatBubbleOvalLeftIcon aria-hidden className="size-5" />
        <p>Ask the Assistant anything. It knows which App you’re in.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-4">
      <ol className="flex flex-col gap-4">
        {messages.map((message) =>
          message.role === "user" ? (
            <li key={message.key} className="flex flex-col items-end gap-1">
              <div className="max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm wrap-break-word whitespace-pre-wrap text-primary-foreground">
                {message.text}
              </div>
              <span className="text-[11px] text-muted-foreground">
                {whereLabel(message.where)}
              </span>
            </li>
          ) : (
            <li key={message.key} className="flex flex-col gap-1 text-sm">
              <Reply
                message={message}
                onTryAgain={
                  onTryAgain && message === last
                    ? () => onTryAgain(message.key)
                    : undefined
                }
              />
            </li>
          ),
        )}
      </ol>
      <div ref={end} />
    </div>
  );
}

function Reply({
  message: { text, status },
  onTryAgain,
}: {
  message: PanelMessage & { role: "assistant" };
  onTryAgain: (() => void) | undefined;
}) {
  if (status === "waiting") return <Thinking />;
  if (status === "in flight") {
    // Its text is on the server only once it lands.
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Thinking />
        <span>Replying…</span>
      </div>
    );
  }
  return (
    <>
      {text && <ReplyText text={text} />}
      {status === "streaming" && (
        <span
          data-testid="cursor"
          aria-hidden
          className="inline-block h-4 w-1.5 animate-pulse bg-foreground"
        />
      )}
      {status === "stopped" && (
        <span className="text-xs text-muted-foreground">Stopped</span>
      )}
      {(status === "failed" || status === "timed out") && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-destructive"
        >
          <ExclamationTriangleIcon aria-hidden className="size-4 shrink-0" />
          <span className="flex-1">
            {text
              ? "The reply stopped part-way."
              : "The Assistant couldn’t reply."}
          </span>
          {onTryAgain && (
            <Button
              size="xs"
              variant="outline"
              className="cursor-pointer"
              onClick={onTryAgain}
            >
              <ArrowPathIcon className="size-4" /> Try again
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** Bouncing dots, until a reply's first text arrives. */
function Thinking() {
  return (
    <div
      role="status"
      aria-label="The Assistant is replying"
      className="flex items-center gap-1 py-1"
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
