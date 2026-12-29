import { appNames } from "./app-names.ts";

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
