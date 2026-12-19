import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";

import type { Proposal } from "../index.ts";

/**
 * The minimised panel: a pill in the panel's corner showing the
 * Conversation's title, or, while a reply is on its way, its status line
 * ("Looking in Worker…") and "Replying…" otherwise, then "Confirm: Request
 * Leave?" while a Proposal waits. Clicking it restores the panel.
 */
export function Pill({
  title,
  replying,
  statusLine,
  waiting,
  onRestore,
}: {
  title: string | undefined;
  replying: boolean;
  /** The reply's status line right now, if it has one. */
  statusLine?: string;
  /** The Proposal waiting to be confirmed, if one is. */
  waiting?: Proposal;
  onRestore: () => void;
}) {
  const label = replying
    ? (statusLine ?? "Replying…")
    : waiting
      ? `Confirm: ${waiting.action}?`
      : (title ?? "Assistant");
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
