import type { BusEvent, OwningAppEvent } from "../index.ts";

/**
 * Where Events go once their write commits: EventBridge on a stage, memory in
 * tests. `publish` resolves once every Event is accepted. It throws a
 * `PublishError` naming the ones refused when only some are, and any other
 * error when it can't tell, so the outbox keeps every Event not accepted.
 * `signal` is aborted once the caller has stopped waiting, so a publisher
 * can cancel what it's sending.
 *
 * `E` is the Events it takes: an owning App's, about its records and their Notes, by default,
 * or Holidays' `HolidaysEvent`.
 */
export interface Publisher<E extends BusEvent = OwningAppEvent> {
  publish(events: E[], options?: { signal?: AbortSignal }): Promise<void>;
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

export interface MemoryPublisher<
  E extends BusEvent = OwningAppEvent,
> extends Publisher<E> {
  /** Every Event accepted, in order. */
  readonly published: E[];
  /** The Events of each `publish`, accepted or not, in order. */
  readonly batches: E[][];
}

/**
 * A `Publisher` that keeps what it's given, for tests. `refuses` picks
 * Events to refuse, as EventBridge refuses single entries; `throws` fails
 * every `publish` with that error.
 */
export function memoryPublisher<E extends BusEvent = OwningAppEvent>({
  refuses,
  throws,
}: {
  refuses?: (event: E) => boolean;
  throws?: Error;
} = {}): MemoryPublisher<E> {
  const published: E[] = [];
  const batches: E[][] = [];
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

/** At most this many Events to a `publish`, as PutEvents takes. */
const batchSize = 10;

/**
 * Publishes `events` to `publisher` 10 at a time, in order, for a script
 * that announces every record of a kind (ADR 0045). A batch that's
 * refused, in part or whole, doesn't stop the rest: once every batch has
 * been tried, it throws a `PublishError` naming every refused Event, so
 * running it again announces them. Any other error stops it at once.
 */
export async function publishInBatches<E extends BusEvent>(
  publisher: Publisher<E>,
  events: readonly E[],
): Promise<void> {
  const refused: string[] = [];
  const reasons: string[] = [];
  for (let start = 0; start < events.length; start += batchSize) {
    try {
      await publisher.publish(events.slice(start, start + batchSize));
    } catch (error) {
      if (!(error instanceof PublishError)) throw error;
      refused.push(...error.refused);
      reasons.push(error.message);
    }
  }
  if (refused.length > 0) throw new PublishError(refused, reasons);
}
