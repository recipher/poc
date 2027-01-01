import { CouldntLoad } from "@poc/ui/patterns/empty-state";
import { useLayoutEffect, useRef } from "react";
import { useRevalidator } from "react-router";

/**
 * What Home couldn't load, and a retry, which loads the whole page again.
 * `waiting` is for an answer that comes after the page, still on its way.
 *
 * Once a retry works its button goes, so focus moves to the section it was
 * in, or the page, unless the User has moved on: whichever is nearest with a
 * `tabIndex` of -1.
 */
export function Unavailable({
  what,
  part = true,
  waiting = false,
}: {
  what: string;
  part?: boolean;
  waiting?: boolean;
}) {
  const revalidator = useRevalidator();
  const message = useRef<HTMLDivElement>(null);
  const retried = useRef(false);

  useLayoutEffect(() => {
    const drawn = message.current!;
    const around = drawn.closest<HTMLElement>("[tabindex='-1']");
    return () => {
      const focused = document.activeElement;
      // A browser may take focus off the button while it's disabled.
      const left = focused === document.body || drawn.contains(focused);
      if (retried.current && left) around?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={message}>
      <CouldntLoad
        noun={{ many: what }}
        part={part}
        retrying={waiting || revalidator.state === "loading"}
        onRetry={() => {
          retried.current = true;
          void revalidator.revalidate();
        }}
      />
    </div>
  );
}
