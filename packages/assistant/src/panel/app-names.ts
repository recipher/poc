import { appLabel } from "@poc/chrome/apps";

import type { UnansweredApp } from "../index.ts";

/**
 * The Apps `slugs` by name, in alphabetical order, as a phrase: "Worker",
 * "Account and Worker", "Account, Time and Worker".
 */
export function appNames(slugs: readonly string[]): string {
  const names = [...new Set(slugs.map(appLabel))].sort((a, b) =>
    a.localeCompare(b),
  );
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * A reply's one status line, while it's on its way: the page it has just
 * asked to open (`opening`, its name), or else the Apps it's looking in
 * (`lookup`, by slug). Nothing where it's doing neither.
 */
export function statusOf({
  opening,
  lookup,
}: {
  opening?: string;
  lookup?: readonly string[];
}): string | undefined {
  if (opening) return `Opening ${opening}…`;
  return lookup && `Looking in ${appNames(lookup)}…`;
}

/** `names` as a phrase, in the order given: "Time and Entities". */
function phrase(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * What's said under a reply whose Apps didn't answer, in the order they
 * didn't: "Time and Entities didn't answer.", then any in Maintenance,
 * "Time is down for maintenance.".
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
    silent.length > 0 && `${phrase(silent)} didn't answer.`,
    down.length > 0 &&
      `${phrase(down)} ${down.length > 1 ? "are" : "is"} down for maintenance.`,
  ]
    .filter(Boolean)
    .join(" ");
}
