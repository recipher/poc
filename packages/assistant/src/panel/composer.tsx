import { StopIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";

import { messageLimit } from "../index.ts";

/** The counter shows from this many characters: 90% of the limit. */
const countFrom = messageLimit * 0.9;

const count = (n: number) => n.toLocaleString("en-GB");

/**
 * Where the User writes, the panel's full width. It grows with its text to
 * 10rem; Enter sends (there's no Send button) and Shift+Enter adds a new
 * line. From 90% of the limit a counter shows, red past it, when Enter won't
 * send. While a reply streams (`replying`), Stop shows inside the box on the
 * right, and writing carries on. `disabled` holds sending back
 * too, but not writing; `locked` holds back both (at the Daily limit). A
 * send `onSend` says was refused puts its text back, unless the User has
 * started another. Its `text` is held outside it (`onTextChange`), so the
 * draft outlives the composer.
 */
export function Composer({
  text,
  onTextChange: setText,
  onSend,
  onStop,
  replying,
  disabled = false,
  locked = false,
}: {
  text: string;
  onTextChange: React.Dispatch<React.SetStateAction<string>>;
  onSend: (text: string) => Promise<boolean> | void;
  onStop: () => void;
  replying: boolean;
  disabled?: boolean;
  locked?: boolean;
}) {
  const over = text.length > messageLimit;
  const canSend =
    !replying && !disabled && !locked && !over && text.trim() !== "";
  const submit = async () => {
    if (!canSend) return;
    setText("");
    if ((await onSend(text)) === false) {
      setText((typed) => (typed === "" ? text : typed));
    }
  };

  return (
    <div className="p-3">
      <div className="relative">
        <textarea
          autoFocus
          aria-label="Message"
          disabled={locked}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void submit();
            }
          }}
          rows={1}
          placeholder="Ask the Assistant…"
          className={cn(
            "block field-sizing-content max-h-40 min-h-9 w-full resize-none rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
            replying && "pr-10",
          )}
        />
        {text.length >= countFrom && (
          <span
            className={cn(
              "absolute bottom-1 text-[11px]",
              replying ? "right-10" : "right-2",
              over ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {count(text.length)}/{count(messageLimit)}
          </span>
        )}
        {replying && (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label="Stop"
            onClick={onStop}
            className="absolute right-1.5 bottom-1.5"
          >
            <StopIcon className="size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
