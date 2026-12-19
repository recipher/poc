import { appNames } from "./app-names.ts";

/**
 * A reply's one status line, while it's on its way: the page it has just
 * asked to open (`opening`, its name), or else the Apps it's looking in
 * (`lookup`, by slug). Nothing where it's doing neither.
 */
export function statusLine({
  opening,
  lookup,
}: {
  opening?: string;
  lookup?: readonly string[];
}): string | undefined {
  if (opening) return `Opening ${opening}…`;
  return lookup && `Looking in ${appNames(lookup)}…`;
}
