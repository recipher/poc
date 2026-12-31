import { appLabel } from "@poc/chrome/apps";

import type { UnansweredApp } from "../index.ts";

export function appNames(slugs: readonly string[]): string {
  return phrase(
    [...new Set(slugs.map(appLabel))].sort((a, b) => a.localeCompare(b)),
  );
}

function phrase(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function didntAnswer(unanswered: readonly UnansweredApp[]): string {
  const names = (maintenance: boolean) => [
    ...new Set(
      unanswered
        .filter((each) => Boolean(each.maintenance) === maintenance)
        .map(({ app }) => appLabel(app)),
    ),
  ];
  const didnt = names(false);
  const down = names(true);
  return [
    didnt.length > 0 && `${phrase(didnt)} didn’t answer.`,
    down.length > 0 &&
      `${phrase(down)} ${down.length > 1 ? "are" : "is"} down for Maintenance.`,
  ]
    .filter(Boolean)
    .join(" ");
}
