import type { LiveAssistant } from "@poc/chrome/components/assistant-button";
import { useState } from "react";

import { AssistantPanel } from "./assistant-panel.tsx";
import { useConversation } from "./use-conversation.ts";
import { useWhere } from "./where.ts";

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
  const [open, setOpen] = useState(false);
  const {
    conversation,
    replying,
    send,
    open: openConversation,
    startNew,
  } = useConversation();
  const { where, read } = useWhere(current, open);

  return {
    button: { open, onToggle: () => setOpen(!open) },
    panel: open ? (
      <AssistantPanel
        conversation={conversation}
        replying={replying}
        where={where}
        onSend={(text) => void send(text, read())}
        onOpen={({ id, title }) => void openConversation(id, title)}
        onNew={startNew}
        onClose={() => setOpen(false)}
      />
    ) : null,
  };
}
