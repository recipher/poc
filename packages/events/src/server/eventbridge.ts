import {
  EventBridgeClient,
  PutEventsCommand,
} from "@aws-sdk/client-eventbridge";

import type { BusEvent } from "../index.ts";
import { PublishError, type Publisher } from "./publisher.ts";

/**
 * A `Publisher` that puts Events on the linked Bus with PutEvents, one entry
 * each, at most 10 at a time (as the outbox's drain gives them).
 *
 * `busName` is read on each publish, not when the publisher is made, so a
 * server without the `Bus` link still starts; its writes just leave their
 * Events in the outbox. PutEvents answers 200 even when entries fail, so each
 * entry's result is checked, and the refused ones are named in a
 * `PublishError`. Region, credentials and endpoint come from the
 * environment: e2e points it at its stub with `AWS_ENDPOINT_URL_EVENTBRIDGE`.
 * It takes any Event, an owning App's or Holidays' `Sync finished`.
 */
export function eventBridgePublisher(
  busName: () => string,
): Publisher<BusEvent> {
  let client: EventBridgeClient | undefined;
  return {
    async publish(events, { signal } = {}) {
      const name = busName();
      // A write waits about 2 s for its drain: two attempts of at most
      // 300 ms to connect and 600 ms to answer, with the retry's backoff
      // (under 100 ms at first), fit inside it. PutEvents takes tens of ms.
      client ??= new EventBridgeClient({
        maxAttempts: 2,
        requestHandler: { connectionTimeout: 300, requestTimeout: 600 },
      });
      const { FailedEntryCount = 0, Entries = [] } = await client.send(
        new PutEventsCommand({
          Entries: events.map((event) => ({
            EventBusName: name,
            Source: event.source,
            DetailType: event.detailType,
            Detail: JSON.stringify(event.detail),
          })),
        }),
        { abortSignal: signal },
      );
      if (FailedEntryCount === 0) return;

      const refused = events.flatMap((event, index) => {
        const entry = Entries[index];
        return entry?.ErrorCode || !entry?.EventId
          ? [
              {
                id: event.detail.id,
                reason: `${entry?.ErrorCode ?? "Unknown"}: ${entry?.ErrorMessage ?? ""}`,
              },
            ]
          : [];
      });
      throw new PublishError(
        refused.map(({ id }) => id),
        refused.map(({ reason }) => reason),
      );
    },
  };
}
