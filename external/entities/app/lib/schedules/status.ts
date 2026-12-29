import type { TooltipColour } from "@poc/ui/components/tooltip";

export type PeriodStatus =
  | { kind: "none" }
  | { kind: "live"; number: number }
  | { kind: "draft"; replaces?: number | undefined; outOfDate?: boolean };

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
