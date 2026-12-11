// A Pay period's status (#540): what its row's stripe and its tooltip say,
// in the List and wherever a calendar flags a period.
import type { TooltipColour } from "@poc/ui/components/tooltip";

/**
 * A Pay period's status: no Schedule; a Live one, by its version number;
 * or a Draft, replacing a Live version should there be one, and Out of
 * date should it no longer match today's data.
 */
export type PeriodStatus =
  | { kind: "none" }
  | { kind: "live"; number: number }
  | { kind: "draft"; replaces?: number | undefined; outOfDate?: boolean };

/**
 * The status in words: `No schedule`, `Live v2`, `Draft · New`,
 * `Draft · Replaces v1`, each Draft's then `· Out of date` should it be.
 */
export function statusInWords(status: PeriodStatus): string {
  switch (status.kind) {
    case "none":
      return "No schedule";
    case "live":
      return `Live v${status.number}`;
    case "draft":
      return [
        "Draft",
        status.replaces === undefined ? "New" : `Replaces v${status.replaces}`,
        ...(status.outOfDate ? ["Out of date"] : []),
      ].join(" · ");
  }
}

/**
 * The status tooltip's colour, as the calendars colour a Schedule: green
 * Live, amber Draft, red Out of date.
 */
export function statusColour(status: PeriodStatus): TooltipColour {
  if (status.kind === "none") return "plain";
  if (status.kind === "live") return "green";
  return status.outOfDate ? "red" : "amber";
}
