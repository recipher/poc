// What a Pay run is, as Home's Copy keeps it and its pages show it (the
// Track glossary). The values are Track's, which its Events carry, and the
// rules are Track's own (`isActive` and `isOpen` in its
// `app/lib/pay-runs.ts`). Change one, change the other.

export const historicalStatuses = ["completed", "cancelled"];

export const closedStates = ["completed", "skipped"];

export const payRunStatusLabels: Partial<Record<string, string>> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  blocked: "Blocked",
};

export const cycleKindLabels: Partial<Record<string, string>> = {
  supplementary: "Supplementary",
  "off-cycle": "Off-cycle",
};
