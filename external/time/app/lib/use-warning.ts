import {
  type RefObject,
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useFetcher } from "react-router";

import { fieldsOf, onFieldsChange } from "./form-fields";
import type { PolicyFormResult } from "./policy-forms";
import type { WarningIntent } from "./warning-action";

/** What a change would do, as far as the server has said. */
export interface Warning {
  /**
   * Whether it's still being worked out for the form as it stands: from the
   * edit that needs it, before it's asked, until the answer is what's shown.
   */
  working: boolean;
  /** Nothing where there's no need to ask, or it couldn't be worked out. */
  found?: Extract<PolicyFormResult, { ok: true }> | undefined;
}

/**
 * Asks the page's action, or the one at `action`, what `question` would do,
 * writing nothing, once it has stood for `after` ms; or nothing, where there's
 * none to ask. Nothing's asked while `paused`. An answer counts only for the question it was asked for.
 */
export function useWarning(
  question: ({ intent: WarningIntent } & Record<string, string>) | undefined,
  {
    after = 0,
    action,
    paused,
  }: { after?: number; action?: string | undefined; paused: boolean },
): Warning {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked = question && JSON.stringify(question);
  // What was last asked, so that only another question is.
  const last = useRef<string>(undefined);
  const [answered, setAnswered] = useState<string>();
  useEffect(() => {
    if (paused || asked === undefined || asked === last.current) return;
    const ask = async () => {
      last.current = asked;
      setAnswered(undefined);
      await submit(JSON.parse(asked) as Record<string, string>, {
        method: "post",
        // It writes nothing, so what the page shows stays as it is.
        defaultShouldRevalidate: false,
        ...(action && { action }),
      });
      // With the answer, which React Router draws in a transition too. One
      // that a later question cut short comes here as well, and isn't it.
      startTransition(() => setAnswered(asked));
    };
    const waiting = setTimeout(() => void ask(), after);
    return () => clearTimeout(waiting);
  }, [asked, after, submit, action, paused]);
  if (asked === undefined) return { working: false };
  if (state !== "idle" || answered !== asked) return { working: true };
  return { working: false, found: data && "ok" in data ? data : undefined };
}

/**
 * What `form` would send as it stands, kept as it changes while `watched`:
 * nothing until it's first drawn. It's read before anything more can be
 * pressed, so that what waits on it leaves no moment to.
 */
export function useFieldsSent(
  form: RefObject<HTMLFormElement | null>,
  watched: boolean,
) {
  const [sent, setSent] = useState<string>();
  // After every render, as the dialog changes some fields itself.
  useLayoutEffect(() => {
    if (watched && form.current) {
      setSent(JSON.stringify(fieldsOf(form.current)));
    }
  });
  useEffect(() => {
    const fields = form.current;
    if (!watched || !fields) return;
    return onFieldsChange(fields, () =>
      // Drawn at once, but not while React is drawing: a select says it has
      // changed from an effect.
      queueMicrotask(() =>
        flushSync(() => setSent(JSON.stringify(fieldsOf(fields)))),
      ),
    );
  }, [form, watched]);
  return sent === undefined
    ? undefined
    : (JSON.parse(sent) as Record<string, string>);
}
