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

/** What the Assistant is doing while it looks in the Apps `slugs`. */
export const lookingIn = (slugs: readonly string[]) =>
  `Looking in ${appNames(slugs)}…`;
