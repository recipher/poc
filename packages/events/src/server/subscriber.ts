import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { createDb, type Connection } from "@poc/db";
import type { Kysely } from "kysely";

import {
  type AccountAnnouncedEvent,
  type BusEvent,
  type CountryYearSnapshotEvent,
  detailSchemas,
  type EmailChangedEvent,
  holidaysDetailTypes,
  isOffCycleEvent,
  isOperationsTeamEvent,
  isOwningAppAnnouncedEvent,
  isPayrollProviderEvent,
  isPayRunEvent,
  isRecordEvent,
  isScheduleEvent,
  isSupplementaryCycleEvent,
  type OffCycleAnnouncedEvent,
  type OperationsTeamAnnouncedEvent,
  type PayrollProviderAnnouncedEvent,
  type ScheduleEvent,
  type SupplementaryCycleAnnouncedEvent,
  legalEntityAnnouncedDetailType,
  type LegalEntityAnnouncedEvent,
  type MilestoneChangedEvent,
  payGroupAnnouncedDetailType,
  type PayGroupAnnouncedEvent,
  type PayRunAnnouncedEvent,
  type PayRunEvent,
  type RecordEvent,
  settingsDetailTypes,
  type WorkerAnnouncedEvent,
  workingWeekAnnouncedDetailType,
  type WorkingWeekAnnouncedEvent,
} from "../index.ts";

export interface EventBridgeEnvelope {
  source: string;
  "detail-type": string;
  detail: unknown;
}

export interface SqsBatch {
  Records: { messageId: string; body: string }[];
}

export interface SqsBatchResponse {
  batchItemFailures: { itemIdentifier: string }[];
}

export interface BufferedOptions {
  /**
   * Whether the App's writers are paused: under Maintenance (ADR 0048),
   * `writerPaused("<app>")` from `@poc/auth/maintenance`, made once per
   * container.
   */
  paused: () => Promise<boolean>;
  /** Defaults to `POC_EVENTS_QUEUE_URL`, set by `declareBusSubscriber`. */
  queueUrl?: string;
  sqs?: { send(command: SendMessageCommand): Promise<unknown> };
}

/** SQS's longest delay (15 minutes, in seconds) for batches handed back during Maintenance. */
const handBackDelay = 900;

/**
 * Buffered subscriber Lambda handler (ADR 0048). While `paused`, re-enqueues
 * fresh copies with a 15-minute delay and acknowledges the originals so
 * Maintenance duration never counts towards `maxReceiveCount` (the backstop
 * for batches arriving despite the paused mapping).
 */
export function bufferedHandler(
  handle: (envelope: EventBridgeEnvelope) => Promise<void>,
  { paused, queueUrl = process.env.POC_EVENTS_QUEUE_URL, sqs }: BufferedOptions,
): (batch: SqsBatch) => Promise<SqsBatchResponse> {
  return async ({ Records }) => {
    if (await paused()) {
      sqs ??= new SQSClient({});
      const batchItemFailures = await handBack(sqs, queueUrl, Records);
      console.warn(
        `Handed back a batch of ${Records.length}: its App is under Maintenance`,
      );
      return { batchItemFailures };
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

async function handBack(
  sqs: NonNullable<BufferedOptions["sqs"]>,
  queueUrl: string | undefined,
  records: SqsBatch["Records"],
): Promise<SqsBatchResponse["batchItemFailures"]> {
  if (!queueUrl) {
    console.error(
      "Couldn't hand a batch back: no POC_EVENTS_QUEUE_URL. It's retried instead.",
    );
    return records.map(({ messageId }) => ({ itemIdentifier: messageId }));
  }
  const failures: SqsBatchResponse["batchItemFailures"] = [];
  for (const { messageId, body } of records) {
    try {
      await sqs.send(
        new SendMessageCommand({
          QueueUrl: queueUrl,
          MessageBody: body,
          DelaySeconds: handBackDelay,
        }),
      );
    } catch (error) {
      console.error(
        `Couldn't hand back ${messageId}: it's retried instead.`,
        error,
      );
      failures.push({ itemIdentifier: messageId });
    }
  }
  return failures;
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

export type ReceivedEvent =
  | RecordEvent
  | AccountAnnouncedEvent
  | WorkerAnnouncedEvent
  | LegalEntityAnnouncedEvent
  | PayGroupAnnouncedEvent
  | WorkingWeekAnnouncedEvent
  | OperationsTeamAnnouncedEvent
  | PayrollProviderAnnouncedEvent
  | SupplementaryCycleAnnouncedEvent
  | OffCycleAnnouncedEvent
  | ScheduleEvent
  | PayRunEvent
  | MilestoneChangedEvent
  | PayRunAnnouncedEvent
  | EmailChangedEvent
  | CountryYearSnapshotEvent;

function isReceivedEvent(event: BusEvent): event is ReceivedEvent {
  return (
    isRecordEvent(event) ||
    isOwningAppAnnouncedEvent(event) ||
    event.detailType === legalEntityAnnouncedDetailType ||
    event.detailType === payGroupAnnouncedDetailType ||
    event.detailType === workingWeekAnnouncedDetailType ||
    isOperationsTeamEvent(event) ||
    isPayrollProviderEvent(event) ||
    isSupplementaryCycleEvent(event) ||
    isOffCycleEvent(event) ||
    isScheduleEvent(event) ||
    isPayRunEvent(event) ||
    event.detailType === settingsDetailTypes.emailChanged ||
    event.detailType === holidaysDetailTypes.holidaysChanged ||
    event.detailType === holidaysDetailTypes.holidaysAnnounced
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
