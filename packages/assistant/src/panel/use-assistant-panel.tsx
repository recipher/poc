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
import { useToolsPrototype } from "./prototype-tools/prototype.tsx";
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
 * The Assistant for the Shell's layout: `button` for the header's
 * `AssistantButton` (through `AppLayout`'s `assistant`), and `panel` to
 * render over the page. `current` is the App shown, the Shell's.
 *
 * Called in the layout, which stays mounted as the User moves between
 * Apps, so the panel stays open and its reply keeps streaming.
 *
 * Given `userSub` (the Session's User's, the Impersonated User's during an
 * Impersonation), the panel is kept in `sessionStorage` for a full page
 * load: open, minimised or closed, its Conversation and the unsent draft,
 * given back after hydration. A new tab starts closed. `button.onSignOut`
 * forgets every User's.
 *
 * Given `shellUrl`, in a Bridged Shell, a reply's Shell links leave the
 * Bridge for their Shell URL in the whole window, as the Shell's own App
 * links do there.
 */
export function useAssistantPanel(
  current: string | undefined,
  { userSub, shellUrl }: { userSub?: string; shellUrl?: string } = {},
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
    refusal,
    send,
    stop,
    tryAgain,
    open: openConversation,
    startNew,
    remove,
  } = useConversation();
  const { list, drop } = useConversationList(open, replying);
  const read = useCallback(() => readWhere(current), [current]);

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
  // PROTOTYPE: scripted scenes in place of the Conversation.
  const prototype = useToolsPrototype();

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
    panel: prototype ? (
      <>
        {prototype.bar}
        {shown !== "closed" && (
          <>
            <AssistantPanel
              conversation={{ title: prototype.title, messages: [] }}
              replying={false}
              list={list}
              hidden={!open}
              draft={draft}
              onDraftChange={setDraft}
              onSend={prototype.onSend}
              onStop={() => {}}
              onTryAgain={() => {}}
              onOpen={() => {}}
              onNew={() => {}}
              onDelete={() => Promise.resolve(false)}
              onMinimise={narrow ? undefined : () => setShown("minimised")}
              onClose={() => setShown("closed")}
              prototype={prototype}
            />
            {shown === "minimised" && (
              <Pill
                title={prototype.pill ?? prototype.title}
                replying={false}
                onRestore={() => setShown("open")}
              />
            )}
          </>
        )}
      </>
    ) : shown === "closed" ? null : (
      <BridgedShellUrl value={shellUrl}>
        <AssistantPanel
          conversation={conversation}
          replying={replying}
          list={list}
          refusal={refusal}
          hidden={!open}
          draft={draft}
          onDraftChange={setDraft}
          onSend={(text) => send(text, read())}
          onStop={() => void stop()}
          onTryAgain={(replyKey) => void tryAgain(replyKey)}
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
        {shown === "minimised" && (
          <Pill
            title={conversation.title}
            replying={replying}
            onRestore={() => setShown("open")}
          />
        )}
      </BridgedShellUrl>
    ),
  };
}

/** Hydration never changes back, so there's nothing to subscribe to. */
const subscribeToNothing = () => () => {};
