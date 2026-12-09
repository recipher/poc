import type { LiveAssistant } from "@poc/chrome/components/assistant-button";
import { useState } from "react";

import { AssistantPanel } from "./assistant-panel.tsx";
import { Pill } from "./pill.tsx";
import { useConversation } from "./use-conversation.ts";
import { useDailyLimit } from "./use-daily-limit.ts";
import { useNarrow } from "./use-narrow.ts";
import { useWhere } from "./where.ts";

/** The panel open, minimised to its pill, or closed. */
type Shown = "open" | "minimised" | "closed";

/**
 * The Assistant for the Shell's layout: `button` for the header's
 * `AssistantButton` (through `AppLayout`'s `assistant`), and `panel` to
 * render over the page. `current` is the App shown, the Shell's.
 *
 * Called in the layout, which stays mounted as the User moves between
 * Apps, so the panel stays open and its reply keeps streaming.
 */
export function useAssistantPanel(current: string | undefined): {
  button: LiveAssistant;
  panel: React.ReactNode;
} {
  const [shown, setShown] = useState<Shown>("closed");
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
  const dailyLimit = useDailyLimit(open, replying);
  const { where, read } = useWhere(current, open);
  const narrow = useNarrow();

  return {
    button: {
      open,
      replying,
      onToggle: () => setShown(open ? "closed" : "open"),
    },
    panel:
      shown === "closed" ? null : (
        <>
          <AssistantPanel
            conversation={conversation}
            replying={replying}
            where={where}
            dailyLimit={dailyLimit}
            refusal={refusal}
            hidden={!open}
            onSend={(text) => send(text, read())}
            onStop={() => void stop()}
            onTryAgain={(replyKey) => void tryAgain(replyKey)}
            onOpen={({ id, title }) => void openConversation(id, title)}
            onNew={startNew}
            onDelete={remove}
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
        </>
      ),
  };
}
