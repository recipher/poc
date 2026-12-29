import { lazy, Suspense, useEffect, useRef, useState } from "react";

/** Lazy-loaded on first panel open so the Markdown renderer stays out of the Shell's first-load bundle. */
export const loadMarkdown = () => import("./markdown.tsx");

const Markdown = lazy(loadMarkdown);

export function ReplyText({
  text,
  streaming,
}: {
  text: string;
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
