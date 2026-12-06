import type { Nudge, NudgingApp } from "../index.ts";

/**
 * Where an App's Nudges go: its topic on the stage's Realtime, or memory in
 * tests. `nudge` resolves once the Nudge is published, and may throw:
 * callers that mustn't fail on it wrap it in {@link bestEffort}.
 */
export interface Nudger {
  nudge(app: NudgingApp, nudge: Nudge): Promise<void>;
}

/** One Nudge, and the App whose pages it's for. */
export interface Nudged {
  app: NudgingApp;
  nudge: Nudge;
}

export interface MemoryNudger extends Nudger {
  /** Every Nudge published, in order. */
  readonly nudged: Nudged[];
}

/** A `Nudger` that keeps what it's given, for tests; `throws` fails each. */
export function memoryNudger({ throws }: { throws?: Error } = {}) {
  const nudged: Nudged[] = [];
  return {
    nudged,
    async nudge(app, nudge) {
      if (throws) throw throws;
      nudged.push({ app, nudge });
    },
  } satisfies MemoryNudger as MemoryNudger;
}

/**
 * `nudger`, logging and swallowing a failed publish: Nudges are best effort
 * (ADR 0016), never retried, and never fail the write or Event behind them.
 */
export function bestEffort(nudger: Nudger): Nudger {
  return {
    async nudge(app, nudge) {
      try {
        await nudger.nudge(app, nudge);
      } catch (error) {
        console.error(
          `Couldn't nudge ${app}'s pages about ${nudge.kind} ${nudge.id}`,
          error,
        );
      }
    },
  };
}
