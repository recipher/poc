import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";

/**
 * The Assistant's panel, as the header's button sees it: whether it's open,
 * and how to open or close it. The Shell owns the panel (`@poc/assistant`).
 */
export type LiveAssistant = {
  open: boolean;
  onToggle(): void;
};

/**
 * The header's speech bubble, which opens and closes the Assistant's panel,
 * shown as pressed while it's open. Without `assistant` (as in Isolation)
 * it's drawn but inert, as the bell is.
 */
export function AssistantButton({ assistant }: { assistant?: LiveAssistant }) {
  if (!assistant) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label="Assistant">
        <ChatBubbleOvalLeftIcon className="size-5" />
      </Button>
    );
  }
  const { open, onToggle } = assistant;
  return (
    <Button
      variant={open ? "secondary" : "ghost"}
      size="icon-sm"
      className="cursor-pointer"
      aria-label="Assistant"
      aria-pressed={open}
      onClick={onToggle}
    >
      <ChatBubbleOvalLeftIcon className="size-5" />
    </Button>
  );
}
