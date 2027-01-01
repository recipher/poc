import type { SubmissionMessages } from "@poc/ui/react-router";

import { possessive } from "./place-names";

/**
 * What the toasts say of a form of the Policies' pages: what it did and to what,
 * by its `name`. Nothing of one that saves nothing, such as a preview.
 */
export function policyToasts(
  submitted: FormData,
): SubmissionMessages | undefined {
  const name = String(submitted.get("name") ?? "");
  const policy = `${possessive(name)} Policy`;
  const says = (
    done: string,
    failed: string,
    what: string,
    dialog?: "dialog",
  ): SubmissionMessages => ({
    saved: `${done} ${what}`,
    failed: `Couldn’t ${failed} ${what}: something went wrong. Try again.`,
    refused: `You no longer have permission to ${failed} ${what}.`,
    ...(dialog && { failedIn: dialog }),
  });
  switch (submitted.get("intent")) {
    case "add-policy":
      // Setting one up says how it went on its own page.
      return submitted.has("setup") ? undefined : says("Added", "add", policy);
    case "remove-policy":
      return says("Removed", "remove", policy, "dialog");
    case "archive-type":
      return says("Archived", "archive", name, "dialog");
    case "restore-type":
      return says("Restored", "restore", name);
    case "deal-with-template":
      return {
        saved: `Marked ${possessive(name)} template as dealt with`,
        failed: `Couldn’t mark ${possessive(name)} template as dealt with: something went wrong. Try again.`,
      };
    default:
      return undefined;
  }
}
