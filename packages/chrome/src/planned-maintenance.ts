/**
 * Planned Maintenance's shape (ADR 0054), here so `@poc/auth`'s reader,
 * which gives it, and the banners, which show it, share one definition. No
 * components and no code, so a server module can import it.
 */

/** Announcement only; shuts nothing by itself. */
export type PlannedEntry = {
  /** ISO 8601 timestamp. */
  at: string;
  /** ISO 8601 timestamp. */
  until?: string;
  message?: string;
};

export type Planned = {
  suite?: PlannedEntry;
  apps: Record<string, PlannedEntry>;
};

/** Neither wins over the other, since suite and App maintenance may be at different times. */
export type PlannedFor = {
  suite?: PlannedEntry;
  app?: PlannedEntry;
};
