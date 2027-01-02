import { submissionOf } from "@poc/ui/react-router";
import { useEffect, useRef } from "react";
import { type Fetcher, useFetcher } from "react-router";

import type { TimeOffField, TimeOffFormResult } from "./time-off-forms";

/**
 * Puts focus on the first thing wrong in a form once the action has refused it, as
 * the answer `refused` says, a new one each time. Give the form the ref it returns.
 */
export function useGoToWrong(refused: unknown) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!refused) return;
    form.current
      ?.querySelector<HTMLElement>("[aria-invalid=true], [data-refusal]")
      ?.focus();
  }, [refused]);
  return form;
}

/**
 * The fetcher of a form about Time off and its errors, from what the action
 * answered, `form` saying too that it failed. Calls `onDone` once each time it saves.
 */
export function useSavingFetcher(onDone?: () => void) {
  const fetcher = useFetcher<TimeOffFormResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const saved = result !== undefined && "ok" in result ? result : undefined;
  // Once for each save, however often the page renders after it.
  const handled = useRef<TimeOffFormResult>(undefined);
  useEffect(() => {
    if (saved && handled.current !== saved) {
      handled.current = saved;
      onDone?.();
    }
  }, [saved, onDone]);
  const errors = errorsOf(fetcher);
  const form = useGoToWrong(saved ? undefined : result);
  return {
    fetcher,
    errors,
    form,
    saving: fetcher.state !== "idle",
    saved: saved !== undefined,
  };
}

type Errors = Partial<Record<TimeOffField, string>>;

/** What a fetcher's answer says is wrong, by field, once it has one. */
export function errorsOf(
  fetcher: Pick<Fetcher<TimeOffFormResult>, "state" | "data">,
): Errors {
  const { running, error } = submissionOf(fetcher);
  const result = running ? undefined : fetcher.data;
  return {
    ...(result && "errors" in result ? result.errors : {}),
    ...(result && error !== undefined ? { form: error } : {}),
  };
}
