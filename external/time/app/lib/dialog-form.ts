import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

import type { PolicyFormResult } from "./policy-forms";

/** A native checkbox or radio, styled for the theme. */
export const tickClass = "shrink-0 size-4 accent-primary";

/**
 * Where one of the Policy page's forms checks its fields instead of
 * writing them, for a Policy set up in one go: the address its `check-…`
 * intent is sent to, and what's done with what they come to.
 */
export interface FormCheck<T> {
  action: string;
  done: (checked: T) => void;
}

/**
 * A fetcher for one of the Policy page's forms, closing its dialog with
 * `close` once the action says it saved. Its errors and what was typed, if
 * the action refused it, are `invalid`.
 */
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
