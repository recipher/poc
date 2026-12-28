// `FilesSubscriber`: Files hears Worker's, Account's, Entities' and
// Settings' Events by a rule on the platform's Bus, in Files' own SST app
// (ADRs 0043, 0117). Copied from Track's `infra/subscriber.ts`, and so from
// the platform's `declareBusSubscriber` (`infra/subscriber.ts`) and
// `declareSubscriber` (`infra/database.ts`), which are the reference: when
// the platform changes how it declares a subscriber, change this to match.
// The difference is the Bus: the platform's, found by its ARN from
// `platformBusArn()`, which grants nothing, with
// `sst.aws.Bus.subscribeQueue`, for a Bus this app didn't create.

import { mappingTags } from "@poc/auth/infra";
import {
  platformBusArn,
  type platformMaintenance,
} from "@poc/auth/platform-links";
import {
  accountSource,
  entitiesSource,
  settingsSource,
  workerSource,
} from "@poc/events";

import { type FilesNetwork, rdsCertificates } from "./database";

/** How long `FilesEvents` and `FilesFailedEvents` keep an Event: SQS's longest, 14 days. */
const eventRetention = 14 * 24 * 60 * 60;

/**
 * How many times `FilesEvents` hands the Lambda an Event before moving
 * it to `FilesFailedEvents`, as the platform's: an Event that fails for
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
 * How many `FilesSubscriber`s `FilesEventSourceMapping` runs at once:
 * SQS's least. Worker's, Account's and Entities' `npm run announce` send an
 * Event per record, all together (ADR 0045), and each Lambda holds a
 * connection to Files' cluster, so they're applied a few batches at a time
 * instead, while the rest wait on `FilesEvents`.
 */
const maximumConcurrency = 2;

/**
 * `FilesSubscriber`: a Lambda for Worker's, Account's, Entities' and
 * Settings' Events on the platform's Bus, applying them to Files' six
 * Copies and to the people who have used it, as `files_app`
 * (`db/subscriber.handler`). In the platform's private subnets on deployed
 * stages, with a 30 s timeout. It takes `migration` as
 * `FILES_DATABASE_MIGRATION`, so it updates only after Files' migrations
 * have run.
 *
 * It's buffered, as the platform's are (ADR 0048): its rule puts each Event
 * on `FilesEvents`, a standard queue kept 14 days, which feeds the Lambda
 * through `FilesEventSourceMapping`, in batches of up to 10 records, each
 * carrying the EventBridge Event, at most `maximumConcurrency` at once. Its
 * handler reports the records that failed, and only those go back on the
 * queue. `npm run maintenance` pauses it by disabling the mapping, which it finds by `mappingTags`, and resumes
 * it by enabling it: the mapping's `enabled` is the script's, so a deploy
 * never changes it. Events wait in the queue meanwhile. The Lambda reads the
 * Maintenance switch too, to hand back a batch that reaches it all the same.
 *
 * Events that fail for good go to `FilesFailedEvents`, a standard queue
 * kept 14 days for inspection: it's both `FilesEvents`' dead-letter
 * queue, after 5 receives, and the rule target's, for an Event
 * EventBridge couldn't put on `FilesEvents` after its default 24 h and
 * 185 attempts.
 *
 * Under `sst dev` the handler runs on the laptop against the local
 * container, hearing the personal stage's Bus.
 */
export function declareSubscriber({
  database,
  network,
  migration,
  maintenance,
}: {
  database: sst.Linkable<object>;
  network?: FilesNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  const failedEvents = new sst.aws.Queue("FilesFailedEvents", {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  const events = new sst.aws.Queue("FilesEvents", {
    visibilityTimeout,
    dlq: { queue: failedEvents.arn, retry: maxReceiveCount },
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  // Its own policy lets the rule put Events on `FilesEvents`.
  const rule = sst.aws.Bus.subscribeQueue(
    "FilesEvents",
    platformBusArn({ stage: $app.stage }),
    events,
    {
      pattern: {
        source: [workerSource, accountSource, entitiesSource, settingsSource],
      },
      transform: {
        target: (args) => {
          args.deadLetterConfig = { arn: failedEvents.arn };
        },
      },
    },
  );

  const subscriber = new sst.aws.Function("FilesSubscriber", {
    handler: "db/subscriber.handler",
    vpc: network,
    link: [database],
    // A paused cluster takes about 15 s to resume.
    timeout: "30 seconds",
    environment: {
      ...(network ? rdsCertificates : {}),
      ...(migration ? { FILES_DATABASE_MIGRATION: migration } : {}),
      // Reads the Maintenance switch, to hand a batch back while Files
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
    "FilesEventSourceMapping",
    {
      eventSourceArn: events.arn,
      functionName: subscriber.arn,
      batchSize: 10,
      functionResponseTypes: ["ReportBatchItemFailures"],
      scalingConfig: { maximumConcurrency },
      // How `npm run maintenance` finds it on the stage.
      tags: {
        [mappingTags.stage]: $app.stage,
        [mappingTags.subscriber]: "FilesSubscriber",
      },
    },
    // Paused and resumed by `npm run maintenance` alone (ADR 0048).
    { ignoreChanges: ["enabled"] },
  );

  // Lets the rule put what it couldn't deliver on `FilesFailedEvents`.
  new aws.sqs.QueuePolicy("FilesFailedEventsPolicy", {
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
