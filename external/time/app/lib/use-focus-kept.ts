import { focusIsNowhere } from "@poc/ui/lib/focus";
import { useLayoutEffect, useRef } from "react";

/**
 * Keeps focus in what it's given to, as `view` changes and takes what had focus with
 * it: a button that opened a form, the form it saved, or what was decided. Give it
 * `tabIndex={-1}` too.
 */
export function useFocusKept<T extends HTMLElement>(view: string) {
  const kept = useRef<T>(null);
  const was = useRef(view);
  useLayoutEffect(() => {
    if (was.current === view) return;
    was.current = view;
    if (focusIsNowhere()) kept.current?.focus({ preventScroll: true });
  }, [view]);
  return kept;
}
