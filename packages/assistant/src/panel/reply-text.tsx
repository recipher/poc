import { lazy, Suspense, useEffect, useRef, useState } from "react";

/**
 * Loads the Markdown renderer, once: `Transcript` calls it when the panel
 * first opens, so the renderer stays out of the Shell's first-load bundle.
 */
export const loadMarkdown = () => import("./markdown.tsx");

const Markdown = lazy(loadMarkdown);

/**
 * A reply's text as Markdown, re-rendered whole at most once an animation
 * frame as it streams, with no repair pass. Until the renderer has loaded
 * it shows as plain text.
 */
export function ReplyText({
  text,
  streaming,
}: {
  text: string;
  /** Whether more of `text` may follow. */
  streaming: boolean;
}) {
  const shown = useFrameThrottled(text);
  return (
    <div
      data-testid="reply"
      className="flex flex-col gap-2 wrap-break-word [&_li>p]:inline"
    >
      <Suspense
        fallback={
          <div data-testid="plain-reply" className="whitespace-pre-wrap">
            {shown}
          </div>
        }
      >
        <Markdown text={shown} streaming={streaming || shown !== text} />
      </Suspense>
    </div>
  );
}

/** `value`, changing at most once an animation frame. */
function useFrameThrottled(value: string): string {
  const [shown, setShown] = useState(value);
  const latest = useRef(value);
  const frame = useRef<number | undefined>(undefined);

  useEffect(() => {
    latest.current = value;
    if (value === shown || frame.current !== undefined) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      setShown(latest.current);
    });
  }, [value, shown]);
  useEffect(
    () => () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    },
    [],
  );
  return shown;
}
