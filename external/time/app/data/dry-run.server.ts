/**
 * What a dry run of a write came to, thrown to roll its transaction back,
 * so that nothing is written or announced: whoever ran it catches it.
 */
export class RolledBack<Outcome> extends Error {
  readonly result: Outcome;
  constructor(result: Outcome) {
    super("A dry run, rolled back.");
    this.result = result;
  }
}

/** Whether a write only finds out what it would do. */
export interface DryRunnable {
  dryRun?: boolean;
}
