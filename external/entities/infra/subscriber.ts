// `EntitiesSubscriber`: Entities hears Account's Events, Holidays'
// snapshots and Working weeks, Worker's Events and Settings' `Email changed` by a rule on the platform's Bus, in
// Entities' own SST app (ADR 0043), and applies them to its Copies of
// Accounts, Holidays, Working weeks and Workers (ADR 0064). Copied from the platform's `declareBusSubscriber`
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
import {
  accountSource,
  holidaysSource,
  settingsSource,
  workerSource,
} from "@poc/events";

import { type EntitiesNetwork, rdsCertificates } from "./database";
import { ownDomainsEnvironment } from "./own-domains";

/** How long `EntitiesEvents` and `EntitiesFailedEvents` keep an Event: SQS's longest, 14 days. */
const eventRetention = 14 * 24 * 60 * 60;

/**
 * How many times `EntitiesEvents` hands the Lambda an Event before moving
 * it to `EntitiesFailedEvents`, as the platform's: an Event that fails for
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
 * How many `EntitiesSubscriber`s `EntitiesEventSourceMapping` runs at once:
 * SQS's least. A first Sync or `npm run announce` in Holidays sends a
 * snapshot per Country-year, a few hundred together (ADR 0055), and each
 * Lambda holds a connection to Entities' cluster, so they're applied a few
 * batches at a time instead, while the rest wait on `EntitiesEvents`.
 */
const maximumConcurrency = 2;

/**
 * `EntitiesSubscriber`: a Lambda for Account's Events (`poc.account`),
 * Holidays' Country-year snapshots and Working weeks (`poc.holidays`, ADRs
 * 0055, 0122) and Worker's
 * Events (`poc.worker`, ADR 0064) on the platform's Bus, applying them to
 * Entities' Copies of Accounts, Holidays, Working weeks and Workers as `entities_app`
 * (`db/subscriber.handler`). It hears Settings' `Email changed`
 * (`poc.settings`) too, which moves or ends the User's memberships of
 * Operations teams and Payroll providers (ADRs 0109, 0110), so it links `bus`, to publish those Changes,
 * `writer`, to write their tuples, and is told our own email domains. In the platform's private
 * subnets on deployed stages, with a 30 s timeout. It takes `migration` as
 * `ENTITIES_DATABASE_MIGRATION`, so it updates only after Entities'
 * migrations have run. It nudges nobody: Entities' pages refetch on
 * navigation.
 *
 * It's buffered, as the platform's are (ADR 0048): its rule puts each Event
 * on `EntitiesEvents`, a standard queue kept 14 days, which feeds the Lambda
 * through `EntitiesEventSourceMapping`, in batches of up to 10 records, each
 * carrying the EventBridge Event, at most `maximumConcurrency` at once. Its handler reports the records that
 * failed, and only those go back on the queue. `npm run maintenance` pauses
 * it by disabling the mapping, which it finds by `mappingTags`, and resumes
 * it by enabling it: the mapping's `enabled` is the script's, so a deploy
 * never changes it. Events wait in the queue meanwhile. The Lambda reads the
 * Maintenance switch too, to hand back a batch that reaches it all the same.
 *
 * Events that fail for good go to `EntitiesFailedEvents`, a standard queue
 * kept 14 days for inspection: it's both `EntitiesEvents`' dead-letter
 * queue, after 5 receives, and the rule target's, for an Event
 * EventBridge couldn't put on `EntitiesEvents` after its default 24 h and
 * 185 attempts.
 *
 * Under `sst dev` the handler runs on the laptop against the local
 * container, hearing the personal stage's Bus.
 */
export function declareSubscriber({
  database,
  bus,
  writer,
  network,
  migration,
  maintenance,
}: {
  database: sst.Linkable<object>;
  bus: sst.Linkable<object>;
  /** `EntitiesFgaWriter`, from `entitiesFgaWriter()`. */
  writer: sst.Linkable<object>;
  network?: EntitiesNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  const failedEvents = new sst.aws.Queue("EntitiesFailedEvents", {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  const events = new sst.aws.Queue("EntitiesEvents", {
    visibilityTimeout,
    dlq: { queue: failedEvents.arn, retry: maxReceiveCount },
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  // Its own policy lets the rule put Events on `EntitiesEvents`.
  const rule = sst.aws.Bus.subscribeQueue(
    "EntitiesEvents",
    platformBusArn({ stage: $app.stage }),
    events,
    {
      pattern: {
        source: [accountSource, holidaysSource, workerSource, settingsSource],
      },
      transform: {
        target: (args) => {
          args.deadLetterConfig = { arn: failedEvents.arn };
        },
      },
    },
  );

  const subscriber = new sst.aws.Function("EntitiesSubscriber", {
    handler: "db/subscriber.handler",
    vpc: network,
    link: [database, bus, writer],
    // A paused cluster takes about 15 s to resume.
    timeout: "30 seconds",
    environment: {
      ...(network ? rdsCertificates : {}),
      ...(migration ? { ENTITIES_DATABASE_MIGRATION: migration } : {}),
      ...ownDomainsEnvironment($app.stage),
      // Reads the Maintenance switch, to hand a batch back while Entities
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
    "EntitiesEventSourceMapping",
    {
      eventSourceArn: events.arn,
      functionName: subscriber.arn,
      batchSize: 10,
      functionResponseTypes: ["ReportBatchItemFailures"],
      scalingConfig: { maximumConcurrency },
      // How `npm run maintenance` finds it on the stage.
      tags: {
        [mappingTags.stage]: $app.stage,
        [mappingTags.subscriber]: "EntitiesSubscriber",
      },
    },
    // Paused and resumed by `npm run maintenance` alone (ADR 0048).
    { ignoreChanges: ["enabled"] },
  );

  // Lets the rule put what it couldn't deliver on `EntitiesFailedEvents`.
  new aws.sqs.QueuePolicy("EntitiesFailedEventsPolicy", {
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
