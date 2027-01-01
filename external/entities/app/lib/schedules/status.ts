import type { Tone } from "@poc/ui/lib/tone";

export type PeriodStatus =
  | { kind: "none" }
  | { kind: "live"; number: number }
  | { kind: "draft"; replaces?: number | undefined; outOfDate?: boolean };

export function statusInWords(status: PeriodStatus): string {
  switch (status.kind) {
    case "none":
      return "No Schedule";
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

export function statusTone(status: PeriodStatus): Tone {
  if (status.kind === "none") return "neutral";
  if (status.kind === "live") return "success";
  return status.outOfDate ? "critical" : "progress";
}
