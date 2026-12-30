/** A Yearly addition in words, as the Entitlements Section lists it. Pure and client-safe. */
import { countryName } from "@poc/ui/lib/countries";

import { shortDayText } from "./days.ts";
import { leaveYearDatesText } from "./leave-year-names.ts";
import { inText } from "./place-names.ts";
import { sectionPaths } from "./sections.ts";
import type { ListedYearlyAddition, NotCounting } from "./yearly-additions.ts";

/** The Leave years it was made for: "every Leave year from 1 Jan 2026, with no end". */
export function yearlyYearsText({
  first,
  last,
}: Pick<ListedYearlyAddition, "first" | "last">) {
  if (last?.start === first.start) {
    return `the Leave year ${leaveYearDatesText(first)} alone`;
  }
  const from = `every Leave year from ${shortDayText(first.start)}`;
  return last ? `${from} to ${shortDayText(last.end)}` : `${from}, with no end`;
}

/** The page of its History. */
export const yearlyAdditionHref = (id: string) =>
  `${sectionPaths.entitlements}/yearly-additions/${id}`;

export function notCountingText(notCounting: NotCounting) {
  switch (notCounting.why) {
    case "stopped":
      return "Doesn’t count: it was stopped, and only Leave years that had ended by then keep it";
    case "ended":
      return "Doesn’t count now: its last Leave year has ended";
    case "country":
      return `Doesn’t count now: it was made for ${inText(countryName(notCounting.madeFor))}, and they’re in another Country`;
    case "type":
      return "Doesn’t count now: their Policy doesn’t count its Type per Leave year";
    case "toCome":
      return `Doesn’t count yet: its first Leave year starts on ${shortDayText(notCounting.from)}`;
  }
}
