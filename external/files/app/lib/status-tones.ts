import type { Tone } from "@poc/ui/lib/tone";

import type { ShownStatus } from "./everything";

const tones: Record<ShownStatus, Tone> = {
  checking: "progress",
  available: "progress",
  collected: "success",
  reported: "critical",
  refused: "critical",
  recalled: "neutral",
  expired: "neutral",
  erased: "neutral",
  misdelivery: "critical",
  needs_team: "warning",
  open: "progress",
  overdue: "critical",
  answered: "progress",
  completed: "success",
  cancelled: "neutral",
};

/** What's overdue no longer waits for anyone once it's `answered`. */
export const statusTone = (status: ShownStatus, answered: boolean): Tone =>
  status === "overdue" && answered ? "neutral" : tones[status];
