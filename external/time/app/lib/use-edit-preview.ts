import { useEffect } from "react";
import { useFetcher } from "react-router";

import type { EditPreview } from "./approval-steps.ts";
import type { TimeOffFormResult } from "./time-off-forms.ts";

/**
 * Asks what saving the dates `fields` hold would do to a request's Approval
 * steps: the page's action runs the save itself and rolls it back
 * (`preview-change-time-off`). `working` while that's awaited, when saving
 * waits, so that it's seen first. Nothing is asked without `fields`, and
 * nothing said where saving would be refused, as saving says why.
 */
export function useEditPreview(fields: Record<string, string> | undefined): {
  working: boolean;
  editing?: EditPreview | undefined;
} {
  const { submit, state, data } = useFetcher<TimeOffFormResult>();
  // By what it says, as `fields` is another object each time it's drawn.
  const sent = fields && JSON.stringify(fields);
  useEffect(() => {
    if (sent === undefined) return;
    void submit(
      {
        ...(JSON.parse(sent) as Record<string, string>),
        intent: "preview-change-time-off",
      },
      { method: "post" },
    );
  }, [sent, submit]);
  if (sent === undefined) return { working: false };
  // Before it's first asked too, as that's only once this has been drawn.
  if (state !== "idle" || !data) return { working: true };
  return { working: false, editing: "ok" in data ? data.editing : undefined };
}
