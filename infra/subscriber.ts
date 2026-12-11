// A Lambda that receives Events from the stage's Bus (ADR 0014), with the
// failure queue every receiver has but Service's, whose Events may be lost
// (ADR 0037). Apps with a database declare theirs through
// `declareSubscriber` (`infra/database.ts`); Access, which has none,
// declares `AccessSubscriber` directly.

import { mappingTags } from "@poc/auth/infra";

import { eventPattern } from "./event-pattern";
import { maintenanceServer } from "./maintenance";

/** How long `<Name>Events` and `<Name>FailedEvents` keep an Event: SQS's longest, 14 days. */
const eventRetention = 14 * 24 * 60 * 60;

/**
 * How many times `<Name>Events` hands its Lambda an Event before moving it
 * to `<Name>FailedEvents`: an Event that fails for good gets there in
 * about 5 × 3 minutes. A batch handed back during Maintenance (ADR 0048)
 * never counts towards it: the handler puts a fresh copy of each record
 * back on the queue (`bufferedHandler`), whose count starts again.
 */
const maxReceiveCount = 5;

/**
 * How long an Event handed to the Lambda stays hidden from it: six times
 * the 30 s timeout every subscriber has, as AWS advises for a queue that
 * feeds a Lambda.
 */
const visibilityTimeout = "3 minutes";

/**
 * A subscriber's `environment`, with `more`, and what it needs to read the
 * Maintenance switch (`maintenanceServer`), added.
 */
function withMaintenance(
  environment: sst.aws.FunctionArgs["environment"],
  more: Record<string, $util.Input<string>> = {},
) {
  return $resolve([$output(environment ?? {}), $output(more)]).apply(
    ([each, extra]) => ({
      ...each,
      ...extra,
      ...maintenanceServer.environment,
    }),
  );
}

/**
 * `<Name>Subscriber`: a Lambda on `bus` for Events whose `source` is one of
 * `sources`, and, given `detailTypes`, whose `detail-type` is one of those,
 * except that a source in `detailTypesOf` gives only its own (as the
 * Inbox's gives Holidays' `Sync finished` alone), made from `fn` (its
 * handler, links, environment, and so on).
 *
 * It's buffered (ADR 0048): its rule puts each Event on `<Name>Events`, a
 * standard queue kept 14 days, which feeds the Lambda through
 * `<Name>EventSourceMapping`, in batches of up to 10 records, each carrying
 * the EventBridge Event. Its handler reports the records that failed
 * (`bufferedHandler`, `@poc/events/server`), and only those go back on the
 * queue. `npm run maintenance` pauses it by disabling the mapping, and
 * resumes it by enabling it: the mapping's `enabled` is the script's, so a
 * deploy never changes it. Events wait in the queue meanwhile.
 *
 * Events that fail for good go to `<Name>FailedEvents`, a standard queue
 * kept 14 days for inspection: it's both `<Name>Events`' dead-letter
 * queue, after 5 receives, and the rule target's, for an Event
 * EventBridge couldn't put on `<Name>Events` after its default 24 h and 185
 * attempts.
 *
 * With `failedEvents: false`, it's unbuffered: there's no queue, and the
 * rule invokes the Lambda directly. An Event that fails for good, after
 * Lambda's default 2 retries, is dropped. For Events whose loss is
 * acceptable, such as the Shell's Page views (ADR 0037).
 */
export function declareBusSubscriber(
  name: string,
  {
    bus,
    sources,
    detailTypes,
    detailTypesOf,
    failedEvents: keepsFailedEvents = true,
    ...fn
  }: {
    bus: sst.aws.Bus;
    sources: string[];
    detailTypes?: string[];
    detailTypesOf?: Record<string, string[]>;
    failedEvents?: boolean;
  } & Pick<
    sst.aws.FunctionArgs,
    "handler" | "vpc" | "link" | "timeout" | "environment" | "concurrency"
  >,
) {
  // Set on the rule itself, over SST's: its `pattern` can't say `$or`.
  const rule = {
    eventPattern: JSON.stringify(
      eventPattern({ sources, detailTypes, detailTypesOf }),
    ),
  };

  if (!keepsFailedEvents) {
    const subscriber = bus.subscribe(
      `${name}Subscriber`,
      {
        ...fn,
        // Lambda's default, as with a queue.
        retries: 2,
        // Reads the Maintenance switch, to drop Events while its App is
        // under Maintenance (ADR 0048): there's no queue to pause.
        permissions: maintenanceServer.permissions,
        environment: withMaintenance(fn.environment),
      },
      { transform: { rule } },
    );
    return {
      subscriber,
      mapping: undefined,
      events: undefined,
      failedEvents: undefined,
    };
  }

  const failedEvents = new sst.aws.Queue(`${name}FailedEvents`, {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  const events = new sst.aws.Queue(`${name}Events`, {
    visibilityTimeout,
    dlq: { queue: failedEvents.arn, retry: maxReceiveCount },
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = eventRetention;
      },
    },
  });

  // Its own policy lets the rule put Events on `<Name>Events`.
  const subscription = bus.subscribeQueue(`${name}Events`, events, {
    transform: {
      rule,
      target: (args) => {
        args.deadLetterConfig = { arn: failedEvents.arn };
      },
    },
  });

  // It reads the Maintenance switch, to hand a batch back while its App is
  // under Maintenance (`bufferedHandler`), putting a copy of each record
  // back on its own queue, `POC_EVENTS_QUEUE_URL`, with `sqs:SendMessage`.
  const subscriber = new sst.aws.Function(`${name}Subscriber`, {
    ...fn,
    environment: withMaintenance(fn.environment, {
      POC_EVENTS_QUEUE_URL: events.url,
    }),
    permissions: [
      ...maintenanceServer.permissions,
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
    `${name}EventSourceMapping`,
    {
      eventSourceArn: events.arn,
      functionName: subscriber.arn,
      batchSize: 10,
      functionResponseTypes: ["ReportBatchItemFailures"],
      // How `npm run maintenance` finds it on the stage.
      tags: {
        [mappingTags.stage]: $app.stage,
        [mappingTags.subscriber]: `${name}Subscriber`,
      },
    },
    // Paused and resumed by `npm run maintenance` alone (ADR 0048).
    { ignoreChanges: ["enabled"] },
  );

  // Lets the rule put what it couldn't deliver on `<Name>FailedEvents`.
  new aws.sqs.QueuePolicy(`${name}FailedEventsPolicy`, {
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
              values: [subscription.apply((s) => s.nodes.rule.arn)],
            },
          ],
        },
      ],
    }).json,
  });

  return { subscriber, mapping, events, failedEvents };
}
