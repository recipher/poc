import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

import type { PolicyFormResult } from "./policy-forms";

export const tickClass = "shrink-0 size-4 accent-primary";

/** How long a form's fields stay as they are before what they'd do is asked, in ms. */
export const settled = 400;

export interface FormCheck<T> {
  action: string;
  done: (checked: T) => void;
}

export function useDialogForm<T = never>(
  close: () => void,
  check?: FormCheck<T>,
) {
  const fetcher = useFetcher<PolicyFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  // What a check came to is handed on once, for the result it came in.
  const handed = useRef<PolicyFormResult>(undefined);
  useEffect(() => {
    if (!saved || result.checked === undefined || handed.current === result) {
      return;
    }
    handed.current = result;
    check?.done(result.checked as T);
  }, [saved, result, check]);
  useEffect(() => {
    if (saved) close();
  }, [saved, close]);
  const invalid = result && "errors" in result ? result : undefined;
  return {
    fetcher,
    saving: fetcher.state !== "idle",
    /** The action's answer, if it refused it. */
    invalid,
    errors: invalid?.errors ?? {},
    values: invalid?.values,
  };
}
