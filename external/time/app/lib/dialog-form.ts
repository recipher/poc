import { useEffect } from "react";
import { useFetcher } from "react-router";

import type { PolicyFormResult } from "./policy-forms";

/** A native checkbox or radio, styled for the theme. */
export const tickClass = "size-4 accent-primary";

/**
 * A fetcher for one of the Policy page's forms, closing its dialog with
 * `close` once the action says it saved. Its errors and what was typed, if
 * the action refused it, are `invalid`.
 */
export function useDialogForm(close: () => void) {
  const fetcher = useFetcher<PolicyFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result;
  useEffect(() => {
    if (saved) close();
  }, [saved, close]);
  const invalid = result && "errors" in result ? result : undefined;
  return {
    fetcher,
    saving: fetcher.state !== "idle",
    errors: invalid?.errors ?? {},
    values: invalid?.values,
  };
}
