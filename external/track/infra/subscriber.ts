// `TrackSubscriber`: Track hears Account's, Worker's and Entities' Events
// by a rule on the platform's Bus, in Track's own SST app (ADR 0043), and
// applies them to its Copies of Accounts, Workers, Legal Entities and Pay
// groups, and its Pay runs. Copied from Entities' `infra/subscriber.ts`, and so from the
// platform's `declareBusSubscriber`
// (`infra/subscriber.ts`) and `declareSubscriber` (`infra/database.ts`),
// which are the reference: when the platform changes how it declares a
// subscriber, change this to match. The difference is the Bus: the
// platform's, found by its ARN from `platformBusArn()`, which grants
// nothing, with `sst.aws.Bus.subscribeQueue`, for a Bus this app didn't
// create.

import { mappingTags } from "@poc/auth/infra";
import {
  platformBusArn,
  type platformMaintenance,
} from "@poc/auth/platform-links";
import { accountSource, entitiesSource, workerSource } from "@poc/events";

import { type TrackNetwork, rdsCertificates } from "./database";

/** How long `TrackEvents` and `TrackFailedEvents` keep an Event: SQS's longest, 14 days. */
const eventRetention = 14 * 24 * 60 * 60;

/**
 * How many times `TrackEvents` hands the Lambda an Event before moving
 * it to `TrackFailedEvents`, as the platform's: an Event that fails for
 * good gets there in about 5 × 3 minutes. A batch handed back during
 * Maintenance (ADR 0048) never counts towards it: the handler puts a fresh
 * copy of each record back on the queue (`bufferedHandler`).
 */
const maxReceiveCount = 5;

/**
 * How long an Event handed to the Lambda stays hidden from it: six times
 * its 30 s timeout, as AWS advises for a queue that feeds a Lambda.
 */
const visibilityTimeout = "3 minutes";

/**
 * How many `TrackSubscriber`s `TrackEventSourceMapping` runs at once:
 * SQS's least. Entities' and Account's `npm run announce` send an Event per
 * record, Live Schedules included, all together (ADR 0045), and each
 * Lambda holds a connection to Track'ss cluster, so they're applied a few
 * batches at a time instead, while the rest wait on `TrackEvents`.
 */
const maximumConcurrency = 2;

/**
 * `TrackSubscriber`: a Lambda for Account's Events (`poc.account`) and
 * Entities' (`poc.entities`) on the platform's Bus, applying them to
 * Track'ss Copies of Accounts, Legal Entities and Pay groups, and making a
 * Pay run of each Live Schedule, as `track_app` (`db/subscriber.handler`).
 * In the platform's private subnets on deployed stages, with a 30 s
 * timeout. It takes `migration` as `TRACK_DATABASE_MIGRATION`, so it
 * updates only after Track's migrations have run. It nudges nobody itself:
 * a Pay run it makes or supersedes announces an Event, which the platform's
 * forwarder turns into a Nudge (ADR 0068).
 *
 * It's buffered, as the platform's are (ADR 0048): its rule puts each Event
 * on `TrackEvents`, a standard queue kept 14 days, which feeds the Lambda
 * through `TrackEventSourceMapping`, in batches of up to 10 records, each
 * carrying the EventBridge Event, at most `maximumConcurrency` at once. Its handler reports the records that
 * failed, and only those go back on the queue. `npm run maintenance` pauses
 * it by disabling the mapping, which it finds by `mappingTags`, and resumes
 * it by enabling it: the mapping's `enabled` is the script's, so a deploy
 * never changes it. Events wait in the queue meanwhile. The Lambda reads the
 * Maintenance switch too, to hand back a batch that reaches it all the same.
 *
 * Events that fail for good go to `TrackFailedEvents`, a standard queue
 * kept 14 days for inspection: it's both `TrackEvents`' dead-letter
 * queue, after 5 receives, and the rule target's, for an Event
 * EventBridge couldn't put on `TrackEvents` after its default 24 h and
 * 185 attempts.
 *
 * Under `sst dev` the handler runs on the laptop against the local
 * container, hearing the personal stage's Bus.
 */
export function declareSubscriber({
  database,
  bus,
  network,
  migration,
  maintenance,
}: {
  database: sst.Linkable<object>;
  /** The platform's Bus, to drain what a Schedule's Pay run left in the outbox. */
  bus: sst.Linkable<object>;
  network?: TrackNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  const failedEvents = new sst.aws.Queue("TrackFailedEvents", {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  const events = new sst.aws.Queue("TrackEvents", {
    visibilityTimeout,
    dlq: { queue: failedEvents.arn, retry: maxReceiveCount },
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  // Its own policy lets the rule put Events on `TrackEvents`.
  const rule = sst.aws.Bus.subscribeQueue(
    "TrackEvents",
    platformBusArn({ stage: $app.stage }),
    events,
    {
      pattern: { source: [accountSource, workerSource, entitiesSource] },
      transform: {
        target: (args) => {
          args.deadLetterConfig = { arn: failedEvents.arn };
        },
      },
    },
  );

  const subscriber = new sst.aws.Function("TrackSubscriber", {
    handler: "db/subscriber.handler",
    vpc: network,
    link: [database, bus],
    // A paused cluster takes about 15 s to resume.
    timeout: "30 seconds",
    environment: {
      ...(network ? rdsCertificates : {}),
      ...(migration ? { TRACK_DATABASE_MIGRATION: migration } : {}),
      // Reads the Maintenance switch, to hand a batch back while Track
      // is under Maintenance, putting a copy of each record back on its own
      // queue with `sqs:SendMessage`.
      ...maintenance.environment,
      POC_EVENTS_QUEUE_URL: events.url,
    },
    permissions: [
      ...maintenance.permissions,
      {
        actions: [
          "sqs:ChangeMessageVisibility",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:ReceiveMessage",
          "sqs:SendMessage",
        ],
        resources: [events.arn],
      },
    ],
  });

  const mapping = new aws.lambda.EventSourceMapping(
    "TrackEventSourceMapping",
    {
      eventSourceArn: events.arn,
      functionName: subscriber.arn,
      batchSize: 10,
      functionResponseTypes: ["ReportBatchItemFailures"],
      scalingConfig: { maximumConcurrency },
      // How `npm run maintenance` finds it on the stage.
      tags: {
        [mappingTags.stage]: $app.stage,
        [mappingTags.subscriber]: "TrackSubscriber",
      },
    },
    // Paused and resumed by `npm run maintenance` alone (ADR 0048).
    { ignoreChanges: ["enabled"] },
  );

  // Lets the rule put what it couldn't deliver on `TrackFailedEvents`.
  new aws.sqs.QueuePolicy("TrackFailedEventsPolicy", {
    queueUrl: failedEvents.url,
    policy: aws.iam.getPolicyDocumentOutput({
      statements: [
        {
          actions: ["sqs:SendMessage"],
          resources: [failedEvents.arn],
          principals: [
            { type: "Service", identifiers: ["events.amazonaws.com"] },
          ],
          conditions: [
            {
              test: "ArnEquals",
              variable: "aws:SourceArn",
              values: [rule.apply((r) => r.nodes.rule.arn)],
            },
          ],
        },
      ],
    }).json,
  });

  return { subscriber, mapping, events, failedEvents };
}
