import { useEffect } from "react";
import { useFetcher } from "react-router";

import type { EditPreview } from "./approval-steps.ts";
import type { TimeOffFormResult } from "./time-off-forms.ts";

/**
 * Asks what saving the dates `fields` hold would do to a request's Approval
 * steps: the page's action runs the save itself and rolls it back
 * (`preview-change-time-off`). `working` while that's awaited, when saving
 * waits, so that it's seen first. `shown` is what it was worked out from,
 * for saving to send back, so that nothing is saved on what it no longer is.
 * Nothing is asked while `saving`, but again after, as a save may be
 * refused because the request changed. Nothing is asked without `fields`,
 * and nothing said where saving would be refused, as saving says why.
 */
export function useEditPreview(
  fields: Record<string, string> | undefined,
  saving: boolean,
): {
  working: boolean;
  editing?: EditPreview | undefined;
  shown?: string | undefined;
} {
  const { submit, state, data } = useFetcher<TimeOffFormResult>();
  // By what it says, as `fields` is another object each time it's drawn.
  const sent = fields && JSON.stringify(fields);
  useEffect(() => {
    if (sent === undefined || saving) return;
    void submit(
      {
        ...(JSON.parse(sent) as Record<string, string>),
        intent: "preview-change-time-off",
      },
      { method: "post" },
    );
  }, [sent, saving, submit]);
  if (sent === undefined) return { working: false };
  // Before it's first asked too, as that's only once this has been drawn.
  if (state !== "idle" || !data) return { working: true };
  return "ok" in data
    ? { working: false, editing: data.editing, shown: data.shown }
    : { working: false };
}
