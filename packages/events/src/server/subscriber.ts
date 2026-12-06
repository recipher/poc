import { createDb, type Connection } from "@poc/db";
import type { Kysely } from "kysely";

import { detailSchemas, type Event } from "../index.ts";

/** What EventBridge hands a subscriber's Lambda: the parts it reads. */
export interface EventBridgeEnvelope {
  source: string;
  "detail-type": string;
  detail: unknown;
}

export interface SubscriberOptions<DB> {
  /**
   * The App's `<App>Database` link, read when the first Event arrives, not
   * when the handler is made: `() => Resource.WorkerDatabase`.
   */
  connection: () => Connection;
  /**
   * Applies an Event to the App's Copies, as `<app>_app`. It must handle
   * duplicates and Events out of order, and ignore Events it doesn't need.
   */
  receive: (db: Kysely<DB>, event: Event) => Promise<void>;
}

/**
 * An `<App>Subscriber`'s Lambda handler. Validates the envelope's `detail`
 * against the schema for its `detail-type` and `source`, then calls
 * `receive` with the typed Event, through one `Kysely` the container keeps.
 *
 * A `detail-type` it doesn't know (from a publisher a deploy ahead) is
 * logged and acknowledged. A known one that doesn't validate throws, so
 * it's retried and, failing for good, lands in `<App>FailedEvents`.
 */
export function subscriberHandler<DB>({
  connection,
  receive,
}: SubscriberOptions<DB>): (envelope: EventBridgeEnvelope) => Promise<void> {
  let db: Kysely<DB> | undefined;

  return async (envelope) => {
    const event = parse(envelope);
    if (!event) return;
    // One connection per container, since each handles one Event at a time.
    // A paused cluster takes about 15 s to resume, inside the 30 s timeout.
    db ??= createDb<DB>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    await receive(db, event);
  };
}

/** The Event in `envelope`, or `undefined` for an unknown `detail-type`. */
function parse({
  source,
  "detail-type": detailType,
  detail,
}: EventBridgeEnvelope): Event | undefined {
  if (!Object.hasOwn(detailSchemas, detailType)) {
    console.warn(
      `Acknowledged an Event with an unknown detail-type, "${detailType}", from ${source}`,
    );
    return undefined;
  }
  const known = detailSchemas[detailType as keyof typeof detailSchemas];
  if (source !== known.source) {
    throw new Error(
      `"${detailType}" comes from ${known.source}, not ${source}`,
    );
  }
  return {
    source: known.source,
    detailType,
    detail: known.schema.parse(detail),
  } as Event;
}
