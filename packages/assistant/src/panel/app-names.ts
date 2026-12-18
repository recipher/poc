import { appLabel } from "@poc/chrome/apps";

import type { UnansweredApp } from "../index.ts";

/**
 * The Apps `slugs` by name, in alphabetical order, as a phrase: "Worker",
 * "Account and Worker", "Account, Time and Worker".
 */
export function appNames(slugs: readonly string[]): string {
  return phrase(
    [...new Set(slugs.map(appLabel))].sort((a, b) => a.localeCompare(b)),
  );
}

/** `names` as a phrase, in the order given: "Time and Entities". */
function phrase(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** What the Assistant is doing while it looks in the Apps `slugs`. */
export const lookingIn = (slugs: readonly string[]) =>
  `Looking in ${appNames(slugs)}…`;

/**
 * What's said under a reply whose Apps didn't answer, in the order they
 * didn't: “Time and Entities didn’t answer.”, then any in Maintenance,
 * “Time is down for maintenance.”
 */
export function didntAnswer(unanswered: readonly UnansweredApp[]): string {
  const names = (maintenance: boolean) => [
    ...new Set(
      unanswered
        .filter((each) => Boolean(each.maintenance) === maintenance)
        .map(({ app }) => appLabel(app)),
    ),
  ];
  const silent = names(false);
  const down = names(true);
  return [
    silent.length > 0 && `${phrase(silent)} didn’t answer.`,
    down.length > 0 &&
      `${phrase(down)} ${down.length > 1 ? "are" : "is"} down for maintenance.`,
  ]
    .filter(Boolean)
    .join(" ");
}
