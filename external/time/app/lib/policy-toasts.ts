import type { SubmissionMessages } from "@poc/ui/react-router";

import type { Part } from "./type-settings/parts";
import { possessive } from "./place-names";

/** Each part of a Type's settings, as its dialog names it after the Type. */
const partNames = {
  settings: "settings",
  steps: "Steps",
  protectedDays: "Protected days",
  schedulingRules: "Scheduling rules",
  cases: "Cases",
} as const satisfies Record<Part, string>;

/** Each of a Policy's settings that isn't a Type's, by what its `intent` ends with. */
const settingNames: Record<string, string> = {
  "leave-year": "the Leave year",
  holidays: "the Holidays",
  timesheet: "the Timesheet",
  "standard-day": "the Standard day",
  "full-time-week": "the Full-time week",
};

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
  const intent = String(submitted.get("intent") ?? "");
  const [does, ...of] = intent.split("-");
  const setting = settingNames[of.join("-")];
  if (setting && does === "set") {
    return says("Saved", "save", setting, "dialog");
  }
  if (setting && does === "clear") {
    return says("Handed back", "hand back", setting, "dialog");
  }
  switch (intent) {
    case "set-type": {
      const part = submitted.get("part") as Part | null;
      const settings = `${possessive(name)} ${partNames[part ?? "settings"]}`;
      return says("Saved", "save", settings, "dialog");
    }
    case "clear-type":
      // With nothing above it, there's nobody to hand it back to.
      return submitted.get("was") === "offered"
        ? says("Stopped offering", "stop offering", name, "dialog")
        : submitted.get("was") === "withdrawn"
          ? says("Stopped withdrawing", "stop withdrawing", name, "dialog")
          : says(
              "Handed back",
              "hand back",
              `${possessive(name)} settings`,
              "dialog",
            );
    case "withdraw-type":
      return says("Withdrew", "withdraw", name, "dialog");
    case "add-type":
      return says(
        "Added",
        "add",
        String(submitted.get("typeName") ?? "").trim(),
        "dialog",
      );
    case "rename-type":
      return {
        ...says("Renamed", "rename", name, "dialog"),
        saved: `Renamed ${name} to ${String(submitted.get("typeName") ?? "").trim()}`,
      };
    case "add-policy":
      // Setting one up may be for one that's there already, setting nothing.
      return submitted.has("there")
        ? says("Saved", "save", policy)
        : says("Added", "add", policy);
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
