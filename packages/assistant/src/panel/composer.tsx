import { StopIcon } from "@heroicons/react/16/solid";
import { ChevronUpIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";

import { messageLimit } from "../index.ts";

/** The counter shows from this many characters: 90% of the limit. */
const countFrom = messageLimit * 0.9;

const count = (n: number) => n.toLocaleString("en-GB");

/**
 * Where the User writes. It grows with its text to 10rem; Enter sends and
 * Shift+Enter adds a new line. From 90% of the limit a counter shows, red
 * past it, when Send is disabled. While a reply streams (`replying`),
 * Send becomes Stop, and writing carries on. `disabled` holds sending back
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
    <form
      className="flex items-end gap-2 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="relative flex-1">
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
          className="block field-sizing-content max-h-40 min-h-9 w-full resize-none rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        />
        {text.length >= countFrom && (
          <span
            className={cn(
              "absolute right-2 bottom-1 text-[11px]",
              over ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {count(text.length)}/{count(messageLimit)}
          </span>
        )}
      </div>
      {replying ? (
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Stop"
          onClick={onStop}
        >
          <StopIcon className="size-4" />
        </Button>
      ) : (
        <Button
          type="submit"
          size="icon"
          variant="outline"
          disabled={!canSend}
          aria-label="Send"
        >
          <ChevronUpIcon className="size-5" />
        </Button>
      )}
    </form>
  );
}
