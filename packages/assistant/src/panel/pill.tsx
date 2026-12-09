import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";

/**
 * The minimised panel: a pill in the panel's corner showing the
 * Conversation's title, or "Replying…" while a reply streams. Clicking it
 * restores the panel.
 */
export function Pill({
  title,
  replying,
  onRestore,
}: {
  title: string | undefined;
  replying: boolean;
  onRestore: () => void;
}) {
  const label = replying ? "Replying…" : (title ?? "Assistant");
  return (
    <button
      type="button"
      aria-label={`Show the Assistant: ${label}`}
      onClick={onRestore}
      className="fixed right-4 bottom-4 z-30 flex max-w-72 cursor-pointer items-center gap-2 rounded-full border bg-background px-4 py-2 text-sm shadow-lg"
    >
      <ChatBubbleOvalLeftIcon
        aria-hidden
        className={cn("size-5 shrink-0", replying && "animate-pulse")}
      />
      <span className="truncate">{label}</span>
    </button>
  );
}
