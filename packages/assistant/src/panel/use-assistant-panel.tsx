import type { LiveAssistant } from "@poc/chrome/components/assistant-button";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { AssistantPanel } from "./assistant-panel.tsx";
import { BridgedShellUrl } from "./bridged-shell-url.ts";
import { Pill } from "./pill.tsx";
import { proposalHeading, proposalReading } from "./proposal-card.tsx";
import {
  forgetAssistant,
  readStoredPanel,
  type Shown,
  storePanel,
} from "./stored-panel.ts";
import { useConversation } from "./use-conversation.ts";
import { useConversationList } from "./use-conversation-list.ts";
import { useNarrow } from "./use-narrow.ts";
import { readWhere } from "./where.ts";

/**
 * Panel state and elements for the Shell layout (stays mounted across App
 * navigations so streaming replies survive). In a Bridged Shell, omit
 * `onOpenPage` so `open_page` doesn't navigate the window out of its Bridge.
 */
export function useAssistantPanel(
  current: string | undefined,
  {
    userSub,
    shellUrl,
    onOpenPage,
  }: {
    userSub?: string;
    shellUrl?: string;
    onOpenPage?: (address: string) => void;
  } = {},
): {
  button: LiveAssistant;
  panel: React.ReactNode;
} {
  const [chosen, setShown] = useState<Shown>("closed");
  const narrow = useNarrow();
  // Below `sm` there's no pill: a panel minimised on a wider screen, or
  // restored minimised, shows whole.
  const shown: Shown = narrow && chosen === "minimised" ? "open" : chosen;
  const [draft, setDraft] = useState("");
  const open = shown === "open";
  const {
    conversation,
    replying,
    statusLine,
    waiting,
    outcome,
    refusal,
    send,
    stop,
    cancelProposal,
    confirmProposal,
    tryAgain,
    open: openConversation,
    startNew,
    remove,
  } = useConversation(shellUrl === undefined ? onOpenPage : undefined);
  const { list, drop, retrying, retry } = useConversationList(open, replying);
  const read = useCallback(() => readWhere(current), [current]);
  const beingAsked = conversation.messages.flatMap((message) =>
    message.role === "assistant" && message.proposal?.state === "asking"
      ? [message.proposal]
      : [],
  )[0];
  const outcomeRead = outcome && proposalReading(outcome);

  // Given back once hydrated, so the server's render (closed) matches. The
  // panel is stored only once it's been given back to `userSub`.
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const [restored, setRestored] = useState<{
    userSub: string;
    conversationId?: string;
  }>();
  if (hydrated && userSub && restored?.userSub !== userSub) {
    const stored = readStoredPanel(userSub);
    setRestored({ userSub, conversationId: stored?.conversationId });
    setShown(stored?.shown ?? "closed");
    setDraft(stored?.draft ?? "");
  }
  const restoredFor = restored?.userSub;
  const restoredConversation = restored?.conversationId;
  useEffect(() => {
    if (restoredConversation) void openConversation(restoredConversation);
  }, [restoredFor, restoredConversation, openConversation]);

  const signedOut = useRef(false);

  const conversationId = conversation.id;
  useEffect(() => {
    if (!userSub || restoredFor !== userSub || signedOut.current) return;
    storePanel(userSub, {
      shown,
      ...(conversationId && { conversationId }),
      draft,
    });
  }, [userSub, restoredFor, shown, conversationId, draft]);

  return {
    button: {
      open,
      replying,
      onToggle: () => setShown(open ? "closed" : "open"),
      onSignOut: () => {
        signedOut.current = true;
        forgetAssistant();
      },
    },
    panel:
      shown === "closed" ? null : (
        <BridgedShellUrl value={shellUrl}>
          <AssistantPanel
            conversation={conversation}
            replying={replying}
            list={list}
            retryingList={retrying}
            onRetryList={retry}
            refusal={refusal}
            hidden={!open}
            draft={draft}
            onDraftChange={setDraft}
            onSend={(text) => send(text, read())}
            onStop={() => void stop()}
            onTryAgain={(replyKey) => void tryAgain(replyKey)}
            onCancelProposal={(proposalId) => void cancelProposal(proposalId)}
            onConfirmProposal={(proposal) => void confirmProposal(proposal)}
            onOpen={({ id, title }) => void openConversation(id, title)}
            onNew={startNew}
            onDelete={async (id) => {
              const deleted = await remove(id);
              if (deleted) drop(id);
              return deleted;
            }}
            onMinimise={narrow ? undefined : () => setShown("minimised")}
            onClose={() => setShown("closed")}
          />
          {/* The one polite live region: outside the panel, which is hidden
              while minimised, so the status line, a Proposal, its Cancel or what
              its Confirm came to is announced then too. */}
          <p aria-live="polite" className="sr-only">
            {replying && statusLine
              ? statusLine
              : waiting
                ? `The Assistant asks you to confirm: ${proposalHeading(waiting)}. ${waiting.summary}. Nothing happens until you confirm.`
                : beingAsked
                  ? proposalReading(beingAsked).badge
                  : outcome && outcomeRead && !outcomeRead.alert
                    ? outcome.state === "done"
                      ? `${proposalHeading(outcome)}. ${outcomeRead.line} ${outcome.summary}.`
                      : `${proposalHeading(outcome)}. ${outcomeRead.badge}. ${outcomeRead.line}`
                    : ""}
          </p>
          {/* A Confirm that came to nothing, or to nobody knowing, is an
              alert. */}
          <p role="alert" className="sr-only">
            {outcome && outcomeRead?.alert
              ? `${proposalHeading(outcome)}. ${outcomeRead.line}`
              : ""}
          </p>
          {shown === "minimised" && (
            <Pill
              title={conversation.title}
              replying={replying}
              statusLine={statusLine}
              waiting={waiting}
              onRestore={() => setShown("open")}
            />
          )}
        </BridgedShellUrl>
      ),
  };
}

/** Hydration never changes back, so there's nothing to subscribe to. */
const subscribeToNothing = () => () => {};
