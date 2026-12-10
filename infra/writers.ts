// Which background writers belong to which App, so `npm run maintenance`
// can pause an App's, or every App's, while it's under Maintenance
// (ADR 0048). `writers.test.ts` holds it to every Bus subscriber and
// scheduled job infra/ declares. Pure data: it declares nothing, so the
// script can import it.

interface Writers {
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
}

/** Each App's, and the Shell's, writers, by slug. */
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
  // Nudges are dropped while the whole suite is under Maintenance.
  shell: {
    subscribers: [{ name: "NudgeForwarder", buffered: false }],
    jobs: [],
  },
  holidays: { subscribers: [], jobs: [] },
} as const satisfies Record<string, Writers>;

/**
 * The tags on each buffered subscriber's event source mapping, by which
 * `npm run maintenance` finds it on a stage: the stage, and the
 * subscriber's resource name, as in `writers`.
 */
export const mappingTags = {
  stage: "poc:stage",
  subscriber: "poc:subscriber",
} as const;
