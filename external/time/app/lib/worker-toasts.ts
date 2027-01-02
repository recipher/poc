import type { SubmissionMessages } from "@poc/ui/react-router";

/**
 * What the toasts say of the forms about one Worker's time: their Time off, what
 * adds to it, such as a Yearly addition, and their Working patterns.
 */

/** Each in words: what it did, and to do it. */
const doing = {
  request: ["Requested", "request"],
  record: ["Recorded", "record"],
  withdraw: ["Withdrew the request for", "withdraw the request for"],
  cancel: ["Cancelled", "cancel"],
  change: ["Changed the dates of", "change the dates of"],
  giveBack: ["Gave back days of", "give back days of"],
  end: ["Ended", "end"],
  approve: ["Approved", "approve"],
  approveStep: ["Approved an Approval step of", "approve an Approval step of"],
  decline: ["Declined", "decline"],
  save: ["Saved", "save"],
  add: ["Added", "add"],
  remove: ["Removed", "remove"],
  adjust: ["Adjusted", "adjust"],
  extend: ["Extended the use-by date of", "extend the use-by date of"],
  give: ["Gave", "give"],
  changeAddition: ["Changed", "change"],
  stop: ["Stopped", "stop"],
} as const;

type Doing = keyof typeof doing;

/**
 * What a form of Time off, of what adds to it, or of a Working pattern, says
 * of itself for its toast: what it does, and the `name` of what it does it to.
 * Hidden fields the action doesn't read.
 */
export const toastFields = (does: Doing, name: string) => ({ does, name });

/**
 * What the toasts say of those forms, each failure said in the form itself. Nothing
 * of one that saves nothing, such as a preview.
 */
export function workerToasts(
  submitted: FormData,
): SubmissionMessages | undefined {
  if (String(submitted.get("intent")).startsWith("preview-")) return undefined;
  const sent = String(submitted.get("does") ?? "save") as Doing;
  // Approving and declining are two buttons of one form.
  const does =
    submitted.get("decision") === "decline"
      ? "decline"
      : sent in doing
        ? sent
        : "save";
  const name = String(submitted.get("name") ?? "it");
  const [done, todo] = doing[does];
  return {
    saved: `${done} ${name}`,
    failed: `Couldn’t ${todo} ${name}: something went wrong. Try again.`,
    refused: `You no longer have permission to ${todo} ${name}.`,
    failedIn: "dialog",
  };
}
