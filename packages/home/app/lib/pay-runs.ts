// What a Pay run is, as Home's Copy keeps it and its pages show it (the
// Track glossary). The values are Track's, which its Events carry, and the
// rules are Track's own (`isActive` and `isOpen` in its
// `app/lib/pay-runs.ts`). Change one, change the other.

/** A Pay run that's over: any other is active. */
export const historicalStatuses = ["completed", "cancelled"];

/** The Milestone states that are no longer open. */
export const closedStates = ["completed", "skipped"];

/** Each active Pay run status as a page names it. */
export const payRunStatusLabels: Partial<Record<string, string>> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  blocked: "Blocked",
};

/** The Cycle kinds a page names: a Regular cycle's Pay run goes without. */
export const cycleKindLabels: Partial<Record<string, string>> = {
  supplementary: "Supplementary",
  "off-cycle": "Off-cycle",
};
