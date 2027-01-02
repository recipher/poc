// Which background writers belong to which App, so `npm run maintenance`
// can pause an App's, or every App's, while it's under Maintenance
// (ADR 0048). `writers.test.ts` holds it to every Bus subscriber and
// scheduled job infra/, and each External App's own SST app, declares, each
// in its own App's row. Pure data: it declares nothing, so the script can
// import it.

import type { WriterOwner } from "@poc/auth/maintenance";

export interface Writers {
  /**
   * Each Bus subscriber, by its resource name. A `buffered` one reads from
   * an SQS queue, whose event source mapping the script disables and
   * enables; an unbuffered one has no queue, so what reaches it during
   * Maintenance is dropped.
   */
  readonly subscribers: readonly {
    readonly name: string;
    readonly buffered: boolean;
  }[];
  /** Each scheduled job, by its resource name: it skips its runs. */
  readonly jobs: readonly string[];
  /**
   * Whether they're an External App's, declared in its own SST app
   * (`external/<slug>/infra/`) and deployed with it.
   */
  readonly external?: true;
}

/** Each App's, and the Shell's, writers, by slug: a row for every one. */
export const writers = {
  worker: {
    subscribers: [{ name: "WorkerSubscriber", buffered: true }],
    jobs: ["WorkerOutboxSweep"],
  },
  account: {
    subscribers: [{ name: "AccountSubscriber", buffered: true }],
    jobs: ["AccountOutboxSweep"],
  },
  home: {
    subscribers: [{ name: "HomeSubscriber", buffered: true }],
    jobs: [],
  },
  settings: {
    subscribers: [{ name: "SettingsSubscriber", buffered: true }],
    jobs: ["SettingsOutboxSweep"],
  },
  inbox: {
    subscribers: [{ name: "InboxSubscriber", buffered: true }],
    jobs: [],
  },
  access: {
    subscribers: [{ name: "AccessSubscriber", buffered: true }],
    jobs: [],
  },
  // Page views may be lost (ADR 0037).
  service: {
    subscribers: [{ name: "ServiceSubscriber", buffered: false }],
    jobs: ["ServiceRetention"],
  },
  // Nudges are dropped while the whole suite is under Maintenance, and the
  // Assistant's Conversations past their days wait to be deleted.
  shell: {
    subscribers: [{ name: "NudgeForwarder", buffered: false }],
    jobs: ["AssistantExpiry"],
  },
  // External Apps, declared in their own SST apps (`external/<slug>/infra/`).
  // A Sync already running finishes; the maintenance page stops new ones.
  holidays: {
    subscribers: [],
    jobs: ["HolidaysOutboxSweep"],
    external: true,
  },
  // `EntitiesBulkGeneration` isn't here, as a Bulk generation already running
  // finishes too (ADR 0048).
  entities: {
    subscribers: [{ name: "EntitiesSubscriber", buffered: true }],
    jobs: ["EntitiesOutboxSweep", "EntitiesDailyJob"],
    external: true,
  },
  time: {
    subscribers: [{ name: "TimeSubscriber", buffered: true }],
    jobs: ["TimeOutboxSweep", "TimeCarryOverJob", "TimeTimesheetReminderJob"],
    external: true,
  },
  track: {
    subscribers: [{ name: "TrackSubscriber", buffered: true }],
    jobs: ["TrackOutboxSweep"],
    external: true,
  },
  files: {
    subscribers: [
      { name: "FilesSubscriber", buffered: true },
      // Hears the scanner and Files' own delayed checks, not the Bus.
      { name: "FilesScanResultsSubscriber", buffered: true },
    ],
    jobs: ["FilesOutboxSweep", "FilesHourlyJob"],
    external: true,
  },
  // None yet.
  payroll: { subscribers: [], jobs: [], external: true },
  expenses: { subscribers: [], jobs: [], external: true },
} as const satisfies Record<WriterOwner, Writers>;
