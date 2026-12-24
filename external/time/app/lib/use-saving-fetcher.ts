import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

import type { TimeOffField, TimeOffFormResult } from "./time-off-forms";

/**
 * The fetcher of a dialog's form and its errors, from what the action
 * answered, calling `onDone` once each time it saves.
 */
export function useSavingFetcher(onDone: () => void) {
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result ? result : undefined;
  // Once for each save, however often the page renders after it.
  const handled = useRef<TimeOffFormResult>(undefined);
  useEffect(() => {
    if (saved && handled.current !== saved) {
      handled.current = saved;
      onDone();
    }
  }, [saved, onDone]);
  const errors: Partial<Record<TimeOffField, string>> =
    result && "errors" in result ? result.errors : {};
  return { fetcher, errors };
}
