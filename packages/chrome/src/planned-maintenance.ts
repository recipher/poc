/**
 * Planned Maintenance's shape (ADR 0054), here so `@poc/auth`'s reader,
 * which gives it, and the banners, which show it, share one definition. No
 * components and no code, so a server module can import it.
 */

/**
 * One announcement of Planned Maintenance: when Maintenance is due to
 * start, when it's expected to end, and what the operator added. It shuts
 * nothing by itself.
 */
export type PlannedEntry = {
  /** When Maintenance is due to start, as an ISO 8601 time. */
  at: string;
  /** When it's expected to end, as an ISO 8601 time, if the operator said. */
  until?: string;
  /** What the banner adds, after its sentence, if the operator said. */
  message?: string;
};

/** What's planned: the whole suite's announcement, and each App's by slug. */
export type Planned = {
  suite?: PlannedEntry;
  apps: Record<string, PlannedEntry>;
};

/**
 * What's planned for one App: the suite's announcement and the App's own,
 * each as it is, neither winning, since they may be for different times.
 */
export type PlannedFor = {
  suite?: PlannedEntry;
  app?: PlannedEntry;
};
