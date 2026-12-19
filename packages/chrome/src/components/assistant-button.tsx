import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { useId } from "react";

/**
 * The Assistant's panel, as the Shell header's button sees it: whether it's open,
 * whether a reply is streaming, and how to open or close it. The Shell owns
 * the panel (`@poc/assistant`).
 */
export type LiveAssistant = {
  open: boolean;
  replying?: boolean;
  onToggle(): void;
  /** Called as the User signs out, so the panel can forget what it kept. */
  onSignOut?(): void;
};

/**
 * The Shell header's speech bubble, which opens and closes the Assistant's panel,
 * shown as pressed while it's open, with a pulsing dot while a reply
 * streams and the panel isn't open. Without `assistant` (as in Isolation)
 * it's drawn but inert, as the bell is.
 */
export function AssistantButton({ assistant }: { assistant?: LiveAssistant }) {
  const describedBy = useId();
  if (!assistant) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label="Assistant">
        <ChatBubbleOvalLeftIcon className="size-5" />
      </Button>
    );
  }
  const { open, replying = false, onToggle } = assistant;
  const dot = replying && !open;
  return (
    <Button
      variant={open ? "secondary" : "ghost"}
      size="icon-sm"
      className="relative cursor-pointer"
      aria-label="Assistant"
      aria-pressed={open}
      aria-describedby={dot ? describedBy : undefined}
      onClick={onToggle}
    >
      <ChatBubbleOvalLeftIcon className="size-5" />
      {dot && (
        <>
          <span
            data-testid="assistant-replying"
            aria-hidden
            className="absolute -top-0.5 -right-0.5 size-2 animate-pulse rounded-full bg-primary"
          />
          <span id={describedBy} className="sr-only">
            The Assistant is replying
          </span>
        </>
      )}
    </Button>
  );
}
