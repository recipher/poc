import { submissionOf } from "@poc/ui/react-router";
import { useEffect, useMemo, useRef } from "react";
import { useFetcher } from "react-router";

import type { PolicyFormResult } from "./policy-forms";
import { useGoToWrong } from "./use-saving-fetcher";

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
  const { error: failed } = submissionOf(fetcher);
  const errors: Partial<Record<string, string>> = {
    ...invalid?.errors,
    ...(result && failed !== undefined && { form: failed }),
  };
  const server = useMemo(() => invalid && refusedAs(invalid), [invalid]);
  const form = useGoToWrong(saved ? undefined : result);
  return {
    fetcher,
    /** For a form without `useInlineChecks`, to go to what the action refused. */
    form,
    saving: fetcher.state !== "idle",
    /** The action's answer, if it refused it. */
    invalid,
    /** The same, for `useInlineChecks`. */
    server,
    errors,
    values: invalid?.values,
  };
}

/**
 * What the action refused, for `useInlineChecks`, which shows an error until its
 * field's value changes. One of a field sent as part of another, such as a Step's,
 * has no value of its own, so it goes as soon as anything changes.
 */
export const refusedAs = ({
  errors,
  values,
}: Extract<PolicyFormResult, { errors: unknown }>) => ({
  errors: errors as Record<string, string>,
  values: {
    ...Object.fromEntries(Object.keys(errors).map((field) => [field, "sent"])),
    ...values,
  },
});
