import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { useId } from "react";

export type LiveAssistant = {
  open: boolean;
  replying?: boolean;
  onToggle(): void;
  onSignOut?(): void;
};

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
