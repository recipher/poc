// `EntitiesSubscriber`: Entities hears Account's Events by a rule on the
// platform's Bus, in Entities' own SST app (ADR 0043), and applies them to
// its Copy of Accounts. Copied from the platform's `declareBusSubscriber`
// (`infra/subscriber.ts`) and `declareSubscriber` (`infra/database.ts`),
// which are the reference: when the platform changes how it declares a
// subscriber, change this to match. The difference is the Bus: the
// platform's, found by its ARN from `platformBusArn()`, which grants
// nothing, with `sst.aws.Bus.subscribe`, for a Bus this app didn't create.

import { platformBusArn } from "@poc/auth/platform-links";
import { accountSource } from "@poc/events";

import { type EntitiesNetwork, rdsCertificates } from "./database";

/** How long `EntitiesFailedEvents` keeps an Event: SQS's longest, 14 days. */
const failedEventRetention = 14 * 24 * 60 * 60;

/**
 * `EntitiesSubscriber`: a Lambda on the platform's Bus for Account's Events
 * (`poc.account`), applying them to Entities' Copy of Accounts as
 * `entities_app` (`db/subscriber.handler`). In the platform's private
 * subnets on deployed stages, with a 30 s timeout. It takes `migration` as
 * `ENTITIES_DATABASE_MIGRATION`, so it updates only after Entities'
 * migrations have run. It nudges nobody: Entities' pages refetch on
 * navigation.
 *
 * Events that fail for good go to `EntitiesFailedEvents`, a standard queue
 * kept 14 days for inspection: it's both the rule target's DLQ, after
 * EventBridge's default 24 h and 185 attempts, and the Lambda's on-failure
 * destination, after Lambda's default 2 retries.
 *
 * Under `sst dev` the handler runs on the laptop against the local
 * container, hearing the personal stage's Bus.
 */
export function declareSubscriber({
  database,
  network,
  migration,
}: {
  database: sst.Linkable<object>;
  network?: EntitiesNetwork;
  migration?: $util.Input<string>;
}) {
  const failedEvents = new sst.aws.Queue("EntitiesFailedEvents", {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = failedEventRetention;
      },
    },
  });

  const subscriber = sst.aws.Bus.subscribe(
    "EntitiesSubscriber",
    platformBusArn({ stage: $app.stage }),
    {
      handler: "db/subscriber.handler",
      vpc: network,
      link: [database],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      environment: {
        ...(network ? rdsCertificates : {}),
        ...(migration ? { ENTITIES_DATABASE_MIGRATION: migration } : {}),
      },
      // Lambda's default, set so SST creates the invoke config that carries
      // the on-failure destination.
      retries: 2,
      permissions: [
        { actions: ["sqs:SendMessage"], resources: [failedEvents.arn] },
      ],
      transform: {
        eventInvokeConfig: (args) => {
          args.destinationConfig = {
            onFailure: { destination: failedEvents.arn },
          };
        },
      },
    },
    {
      pattern: { source: [accountSource] },
      transform: {
        target: (args) => {
          args.deadLetterConfig = { arn: failedEvents.arn };
        },
      },
    },
  );

  // Lets the rule put what it couldn't deliver on the queue.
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
              values: [subscriber.apply((s) => s.nodes.rule.arn)],
            },
          ],
        },
      ],
    }).json,
  });

  return { subscriber, failedEvents };
}
