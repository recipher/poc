import { ArrowUpIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { messageLimit } from "../index.ts";

/** The counter shows from this many characters: 90% of the limit. */
const countFrom = messageLimit * 0.9;

const count = (n: number) => n.toLocaleString("en-GB");

/**
 * Where the User writes. It grows with its text to 10rem; Enter sends and
 * Shift+Enter adds a new line. From 90% of the limit a counter shows, red
 * past it, when Send is disabled. `disabled` holds sending back (while a
 * reply streams), but not writing; `locked` holds back both (at the Daily
 * limit).
 */
export function Composer({
  onSend,
  disabled,
  locked = false,
}: {
  onSend: (text: string) => void;
  disabled: boolean;
  locked?: boolean;
}) {
  const [text, setText] = useState("");
  const over = text.length > messageLimit;
  const canSend = !disabled && !locked && !over && text.trim() !== "";
  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText("");
  };

  return (
    <form
      className="flex items-end gap-2 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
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
              submit();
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
      <Button type="submit" size="icon" disabled={!canSend} aria-label="Send">
        <ArrowUpIcon className="size-5" />
      </Button>
    </form>
  );
}
