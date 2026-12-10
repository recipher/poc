import { createDb, type Connection } from "@poc/db";
import type { Kysely } from "kysely";

import {
  accountAnnouncedDetailType,
  type AccountAnnouncedEvent,
  type BusEvent,
  detailSchemas,
  type EmailChangedEvent,
  isRecordEvent,
  type RecordEvent,
  settingsDetailTypes,
} from "../index.ts";

/** What EventBridge hands a subscriber's Lambda: the parts it reads. */
export interface EventBridgeEnvelope {
  source: string;
  "detail-type": string;
  detail: unknown;
}

/**
 * What SQS hands a buffered subscriber's Lambda (ADR 0048): a batch of
 * records, each carrying in its `body` the EventBridge Event that the
 * subscriber's rule put on its queue. The parts it reads.
 */
export interface SqsBatch {
  Records: { messageId: string; body: string }[];
}

/**
 * What a buffered subscriber's Lambda answers SQS: the records that failed,
 * which stay on the queue to be retried, while the rest are deleted. The
 * event source mapping reports batch item failures.
 */
export interface SqsBatchResponse {
  batchItemFailures: { itemIdentifier: string }[];
}

/**
 * The Maintenance switch, as a buffered subscriber reads it: the entry its
 * App is under, the suite's or its own, if any. `@poc/auth/maintenance`'s
 * `maintenanceReader()` is one.
 */
export interface MaintenanceSwitchReader {
  app(slug: string): Promise<object | undefined>;
}

/** Which App a buffered subscriber writes for, and the switch it checks. */
export interface BufferedOptions {
  /** The App's slug, as the switch and `infra/writers.ts` key it. */
  app: string;
  /** The Maintenance switch (ADR 0048). */
  maintenance: MaintenanceSwitchReader;
}

/**
 * A buffered subscriber's Lambda handler (ADR 0048), from `handle`, which
 * takes one EventBridge Event: hands it each record's Event in turn, and
 * reports each that throws, or isn't JSON, as a batch item failure, logged,
 * without failing the rest. A failed record is retried until its queue's
 * `maxReceiveCount`, then lands in `<App>FailedEvents`.
 *
 * While `app`, or the whole suite, is under Maintenance, it hands the whole
 * batch back to the queue, handling none of it: the backstop for a batch
 * that reaches it though `npm run maintenance` paused its mapping, through
 * the switch's 30 s cache or a mapping that drifted. The queue's
 * `maxReceiveCount` is high enough that a batch handed back can't reach
 * `<App>FailedEvents` meanwhile.
 */
export function bufferedHandler(
  handle: (envelope: EventBridgeEnvelope) => Promise<void>,
  { app, maintenance }: BufferedOptions,
): (batch: SqsBatch) => Promise<SqsBatchResponse> {
  return async ({ Records }) => {
    if (await maintenance.app(app)) {
      console.warn(
        `Handed back a batch of ${Records.length}: ${app} is under Maintenance`,
      );
      return {
        batchItemFailures: Records.map(({ messageId }) => ({
          itemIdentifier: messageId,
        })),
      };
    }
    const batchItemFailures: SqsBatchResponse["batchItemFailures"] = [];
    for (const { messageId, body } of Records) {
      let what = "an unreadable Event";
      try {
        const envelope = JSON.parse(body) as EventBridgeEnvelope;
        what = `"${envelope["detail-type"]}"`;
        await handle(envelope);
      } catch (error) {
        console.error(
          `Failed on ${what} (${messageId}), to be retried:`,
          error,
        );
        batchItemFailures.push({ itemIdentifier: messageId });
      }
    }
    return { batchItemFailures };
  };
}

export interface EventHandlerOptions {
  /**
   * Acts on an Event: any on the Bus, Holidays' too, though a receiver
   * hears only the `source`s its rule names. It must handle duplicates and
   * Events out of order, and ignore Events it doesn't need. What it throws
   * is retried.
   */
  receive: (event: BusEvent) => Promise<void>;
}

/**
 * A subscriber's Lambda handler for an App with no database. Validates the
 * envelope's `detail` against the schema for its `detail-type` and
 * `source`, then calls `receive` with the typed Event.
 *
 * A `detail-type` it doesn't know (from a publisher a deploy ahead) is
 * logged and acknowledged. A known one that doesn't validate throws, so
 * it's retried and, failing for good, lands in `<App>FailedEvents`.
 */
export function eventHandler({
  receive,
}: EventHandlerOptions): (envelope: EventBridgeEnvelope) => Promise<void> {
  return async (envelope) => {
    const event = parse(envelope);
    if (event) await receive(event);
  };
}

/**
 * What `subscriberHandler` hands an App with a database: Events about
 * records, an owning App's or Entities' Legal Entities, which it keeps
 * Copies of; `Account announced`, for an App that keeps a Copy of Accounts
 * to apply as it applies any Account Event, and any other to ignore (ADR
 * 0045); and Settings' `Email changed`, for it to move the records it keys
 * by the old email (ADR 0031).
 */
export type ReceivedEvent =
  RecordEvent | AccountAnnouncedEvent | EmailChangedEvent;

/** Whether `event` is one `subscriberHandler` hands an App's `receive`. */
function isReceivedEvent(event: BusEvent): event is ReceivedEvent {
  return (
    isRecordEvent(event) ||
    event.detailType === accountAnnouncedDetailType ||
    event.detailType === settingsDetailTypes.emailChanged
  );
}

export interface SubscriberOptions<DB> extends BufferedOptions {
  /**
   * The App's `<App>Database` link, read when the first Event arrives, not
   * when the handler is made: `() => Resource.WorkerDatabase`.
   */
  connection: () => Connection;
  /**
   * Applies an Event to the App's Copies, or its own records, as
   * `<app>_app`. It must handle duplicates and Events out of order, and
   * ignore Events it doesn't need.
   */
  receive: (db: Kysely<DB>, event: ReceivedEvent) => Promise<void>;
}

/**
 * An `<App>Subscriber`'s Lambda handler for an App with a database, which
 * reads its Events from its queue (`bufferedHandler`): `eventHandler`,
 * with `receive` also given one `Kysely` the container
 * keeps, made when the first known Event arrives. It hands `receive` the
 * `ReceivedEvent`s: Events about records, Legal Entities' included, which
 * Copies are kept of, `Account announced`, and Settings' `Email changed`.
 * Any other (Holidays' `Sync finished`, which no App with a database needs,
 * Worker's and Account's `Email change requested`, which only Settings' own
 * handler takes, or Settings' `Email change refused`, which only the Inbox
 * tells anyone of) is logged and acknowledged. While `app` is under
 * Maintenance, it hands each batch back (`bufferedHandler`).
 */
export function subscriberHandler<DB>({
  connection,
  receive,
  ...buffered
}: SubscriberOptions<DB>): (batch: SqsBatch) => Promise<SqsBatchResponse> {
  let db: Kysely<DB> | undefined;

  return bufferedHandler(
    eventHandler({
      receive: async (event) => {
        if (!isReceivedEvent(event)) {
          console.warn(
            `Acknowledged "${event.detailType}" from ${event.source}: no Copy is kept of it`,
          );
          return;
        }
        // One connection per container, since each handles one Event at a
        // time. A paused cluster takes about 15 s to resume, inside the 30 s
        // timeout.
        db ??= createDb<DB>(connection(), {
          max: 1,
          connectionTimeoutMillis: 25_000,
        });
        return receive(db, event);
      },
    }),
    buffered,
  );
}

/** The Event in `envelope`, or `undefined` for an unknown `detail-type`. */
function parse({
  source,
  "detail-type": detailType,
  detail,
}: EventBridgeEnvelope): BusEvent | undefined {
  if (!Object.hasOwn(detailSchemas, detailType)) {
    console.warn(
      `Acknowledged an Event with an unknown detail-type, "${detailType}", from ${source}`,
    );
    return undefined;
  }
  const known = detailSchemas[detailType as keyof typeof detailSchemas];
  const sources: readonly string[] = [known.source].flat();
  if (!sources.includes(source)) {
    throw new Error(
      `"${detailType}" comes from ${sources.join(" or ")}, not ${source}`,
    );
  }
  return {
    source,
    detailType,
    detail: known.schema.parse(detail),
  } as BusEvent;
}
