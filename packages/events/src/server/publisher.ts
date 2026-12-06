import type { Event } from "../index.ts";

/**
 * Where Events go once their write commits: EventBridge on a stage, memory in
 * tests. `publish` resolves once every Event is accepted. It throws a
 * `PublishError` naming the ones refused when only some are, and any other
 * error when it can't tell, so the outbox keeps every Event not accepted.
 * `signal` is aborted once the caller has stopped waiting, so a publisher
 * can cancel what it's sending.
 */
export interface Publisher {
  publish(events: Event[], options?: { signal?: AbortSignal }): Promise<void>;
}

/** Some of a `publish`'s Events were refused; the rest were accepted. */
export class PublishError extends Error {
  /** The refused Events' ids (`detail.id`). */
  readonly refused: string[];

  constructor(refused: string[], reasons: string[]) {
    super(
      `${refused.length} Event(s) weren't published: ${reasons.join("; ")}`,
    );
    this.name = "PublishError";
    this.refused = refused;
  }
}

export interface MemoryPublisher extends Publisher {
  /** Every Event accepted, in order. */
  readonly published: Event[];
  /** The Events of each `publish`, accepted or not, in order. */
  readonly batches: Event[][];
}

/**
 * A `Publisher` that keeps what it's given, for tests. `refuses` picks
 * Events to refuse, as EventBridge refuses single entries; `throws` fails
 * every `publish` with that error.
 */
export function memoryPublisher({
  refuses,
  throws,
}: {
  refuses?: (event: Event) => boolean;
  throws?: Error;
} = {}): MemoryPublisher {
  const published: Event[] = [];
  const batches: Event[][] = [];
  return {
    published,
    batches,
    async publish(events) {
      batches.push(events);
      if (throws) throw throws;
      const refused = events.filter((event) => refuses?.(event));
      published.push(...events.filter((event) => !refused.includes(event)));
      if (refused.length > 0) {
        throw new PublishError(
          refused.map((event) => event.detail.id),
          refused.map(() => "refused"),
        );
      }
    },
  };
}
