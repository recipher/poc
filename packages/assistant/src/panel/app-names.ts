import { appLabel } from "@poc/chrome/apps";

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
