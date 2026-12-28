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

/** Whether a buffered subscriber's App stands down, and how it does. */
export interface BufferedOptions {
  /**
   * Whether the App's writers are paused: under Maintenance (ADR 0048),
   * `writerPaused("<app>")` from `@poc/auth/maintenance`, made once per
   * container.
   */
  paused: () => Promise<boolean>;
  /**
   * The subscriber's own queue, `<App>Events`, which a batch handed back is
   * put back on: by default, `POC_EVENTS_QUEUE_URL`, which
   * `declareBusSubscriber` sets.
   */
  queueUrl?: string;
  /**
   * The SQS client a batch handed back is put back through: by default,
   * one made when first needed.
   */
  sqs?: { send(command: SendMessageCommand): Promise<unknown> };
}

/**
 * How long a record handed back during Maintenance waits on its queue before
 * it's handed out again, in seconds: SQS's longest delay, 15 minutes.
 */
const handBackDelay = 900;

/**
 * A buffered subscriber's Lambda handler (ADR 0048), from `handle`, which
 * takes one EventBridge Event: hands it each record's Event in turn, and
 * reports each that throws, or isn't JSON, as a batch item failure, logged,
 * without failing the rest. A failed record is retried until its queue's
 * `maxReceiveCount`, then lands in `<App>FailedEvents`.
 *
 * While `paused`, it hands the whole batch back, handling none of it: the
 * backstop for a batch that reaches it though `npm run maintenance` paused
 * its mapping, through the switch's 30 s cache or a mapping that drifted. It
 * puts a fresh copy of each record on its queue, 15 minutes off, and
 * acknowledges the original, so however long Maintenance lasts, none of it
 * counts towards `maxReceiveCount`. A record it couldn't put back, logged,
 * it reports as failed instead, to come back as usual. A copy put back whose
 * original then isn't deleted is handled twice, which `handle` tolerates as
 * it does any duplicate.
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

/**
 * Puts a copy of each of `records` on the queue at `queueUrl`, delayed by
 * `handBackDelay`, and answers those it couldn't, logged, as failures.
 */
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

/**
 * What `subscriberHandler` hands an App with a database: Events about
 * records, an owning App's, Entities' Legal Entities and Pay groups,
 * Holidays' or Entities' Working weeks (ADR 0122), and the Operations teams, Payroll providers,
 * Supplementary cycles and Off-cycles Track copies, which it keeps Copies
 * of; each of those announced again, for an App that keeps a Copy of them
 * to apply as it applies any of the record's Events, and any other to
 * ignore (ADR 0045); Entities' `Schedule approved` and `Schedule
 * announced`, for Track's Pay runs; Track's about a Pay run, `Pay run
 * announced` included, for Home's Copy of Pay runs; Settings' `Email
 * changed`, for it to move the records it keys by the old email (ADR 0031); and Holidays' Country-year snapshots,
 * `Holidays changed` and `Holidays announced`, for Entities' and Account's
 * Copies of Holidays (ADRs 0055, 0063).
 */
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

/** Whether `event` is one `subscriberHandler` hands an App's `receive`. */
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

/**
 * An `<App>Subscriber`'s Lambda handler for an App with a database, which
 * reads its Events from its queue (`bufferedHandler`): `eventHandler`,
 * with `receive` also given one `Kysely` the container
 * keeps, made when the first known Event arrives. It hands `receive` the
 * `ReceivedEvent`s: Events about records, Legal Entities' and Pay groups'
 * included, which Copies are kept of, each record announced again, Track's
 * about a Pay run, Settings' `Email changed`, and Holidays' Country-year
 * snapshots.
 * Any other (Holidays' `Sync finished`, which no App with a database needs,
 * Entities' `Payroll provider memberships ending` and `Overseas basis review
 * due`, which are reminders,
 * Worker's and Account's `Email change requested`, which only Settings' own
 * handler takes, or Settings' `Email change refused`, which only the Inbox
 * tells anyone of) is logged and acknowledged. While `paused`, it hands
 * each batch back (`bufferedHandler`).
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
