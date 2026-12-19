import {
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { useEffect, useLayoutEffect, useRef } from "react";

import { holdsItsReply, type Proposal, worthTryingAgain } from "../index.ts";
import { appNames, didntAnswer } from "./app-names.ts";
import { ProposalCard } from "./proposal-card.tsx";
import { loadMarkdown, ReplyText } from "./reply-text.tsx";
import { statusLine } from "./status-line.ts";
import type { PanelMessage } from "./use-conversation.ts";

/**
 * The Conversation's messages, scrolled to the newest, padding and all.
 * While the User is at the bottom it stays there as a reply grows, after
 * each render as well as each delta, since a reply's text renders a frame
 * late and its Markdown loads lazily; scrolled up, they're left there. Each User message is
 * shown as the plain text typed.
 * A reply shows bouncing dots until its first text, with one status line
 * beside them while it looks things up or opens a page, changed in place
 * by each lookup and gone once text arrives, then its text as
 * Markdown, with a cursor after its last block while it streams; one in
 * flight on the server, in a Conversation opened mid-reply, shows the dots
 * and "Replying…" until it lands. A finished reply that looked things up
 * names the Apps that answered beneath it, muted: "From Account and
 * Worker". One that opened a page in this tab says "Opened" there, from
 * its first text. One that ran out of length says "This reply was cut
 * short" there. A stopped
 * reply is labelled so; a failed or timed-out one has an alert, and the
 * last one Try again (`onTryAgain`, unless a reply is running). A finished
 * reply whose App didn't answer has an alert too, while it's the last:
 * “Time didn’t answer.”, with Try again, or "Time is down for
 * maintenance.", with none when that's the only cause. A reply that made
 * a Proposal has its card under it (`ProposalCard`), whose Cancel is
 * `onCancelProposal`, and whose Confirm and Try again are
 * `onConfirmProposal`; once Confirm has asked its App, the reply has no
 * Try again of its own, which would take the card away. With no
 * messages it says what the Assistant is, unless they're `loading`.
 */
export function Transcript({
  messages,
  loading = false,
  onTryAgain,
  onCancelProposal,
  onConfirmProposal,
}: {
  messages: PanelMessage[];
  loading?: boolean;
  onTryAgain?: (replyKey: string) => void;
  onCancelProposal: (proposalId: string) => void;
  onConfirmProposal: (proposal: Proposal) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLOListElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    // The panel's first opening loads the Markdown renderer.
    void loadMarkdown();
  }, []);
  const last = messages.at(-1);
  const empty = messages.length === 0;
  useLayoutEffect(() => {
    // A new message, sent or opened: back to the bottom.
    pinned.current = true;
    toBottom(scroller.current);
  }, [messages.length]);
  useEffect(() => {
    const list = content.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) toBottom(scroller.current);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [empty]);

  if (messages.length === 0) {
    if (loading) return <div aria-busy className="flex-1" />;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
        <ChatBubbleOvalLeftIcon aria-hidden className="size-5" />
        <p>Ask the Assistant anything.</p>
      </div>
    );
  }
  return (
    <div
      ref={scroller}
      data-testid="transcript"
      className="flex flex-1 flex-col overflow-y-auto p-4"
      onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        pinned.current = scrollHeight - scrollTop - clientHeight < 32;
      }}
    >
      <ol ref={content} className="flex flex-col gap-4">
        {messages.map((message) =>
          message.role === "user" ? (
            <li key={message.key} className="flex flex-col items-end gap-1">
              <div className="max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm wrap-break-word whitespace-pre-wrap text-primary-foreground">
                {message.text}
              </div>
            </li>
          ) : (
            <li key={message.key} className="flex flex-col gap-1 text-sm">
              <Reply
                message={message}
                last={message === last}
                onTryAgain={
                  onTryAgain && message === last
                    ? () => onTryAgain(message.key)
                    : undefined
                }
                onCancelProposal={onCancelProposal}
                onConfirmProposal={onConfirmProposal}
              />
            </li>
          ),
        )}
      </ol>
    </div>
  );
}

function toBottom(scroller: HTMLElement | null) {
  if (scroller) scroller.scrollTop = scroller.scrollHeight;
}

function Reply({
  message: {
    text,
    status,
    lookup,
    opening,
    opened,
    apps,
    unanswered,
    cutOff,
    proposal,
  },
  last,
  onTryAgain,
  onCancelProposal,
  onConfirmProposal,
}: {
  message: PanelMessage & { role: "assistant" };
  /** Whether it's the Conversation's last message. */
  last: boolean;
  onTryAgain: (() => void) | undefined;
  onCancelProposal: (proposalId: string) => void;
  onConfirmProposal: (proposal: Proposal) => void;
}) {
  const line = statusLine({ opening, lookup });
  const failed = status === "failed" || status === "timed out";
  // The Apps that didn't answer a reply that otherwise finished.
  const unansweredShown =
    status === "complete" && last && unanswered && unanswered.length > 0
      ? unanswered
      : undefined;
  const card = proposal && (
    <ProposalCard
      proposal={proposal}
      ended={status !== "waiting" && status !== "streaming"}
      onCancel={() => onCancelProposal(proposal.id)}
      onConfirm={() => onConfirmProposal(proposal)}
    />
  );
  if (status === "waiting") {
    return (
      <>
        {line ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Thinking />
            <span data-testid="status-line">{line}</span>
          </div>
        ) : (
          <Thinking />
        )}
        {card}
      </>
    );
  }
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
      {text && <ReplyText text={text} streaming={status === "streaming"} />}
      {status === "streaming" && (
        <span
          data-testid="cursor"
          aria-hidden
          className="inline-block h-4 w-1.5 animate-pulse bg-foreground"
        />
      )}
      {status === "streaming" && line && (
        <span
          data-testid="status-line"
          className="text-xs text-muted-foreground"
        >
          {line}
        </span>
      )}
      {opened && <span className="text-xs text-muted-foreground">Opened</span>}
      {status !== "streaming" && apps && apps.length > 0 && (
        <span className="text-xs text-muted-foreground">
          From {appNames(apps)}
        </span>
      )}
      {status === "complete" && cutOff && (
        <span className="text-xs text-muted-foreground">
          This reply was cut short
        </span>
      )}
      {status === "stopped" && (
        <span className="text-xs text-muted-foreground">Stopped</span>
      )}
      {card}
      {(failed || unansweredShown) && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-destructive"
        >
          <ExclamationTriangleIcon aria-hidden className="size-4 shrink-0" />
          <span className="flex-1">
            {unansweredShown
              ? didntAnswer(unansweredShown)
              : text
                ? "The reply stopped part-way."
                : "The Assistant couldn’t reply."}
          </span>
          {onTryAgain &&
            (!unansweredShown || worthTryingAgain(unansweredShown)) &&
            !(proposal && holdsItsReply(proposal.state)) && (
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
