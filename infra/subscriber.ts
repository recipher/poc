// A Lambda that receives Events from the stage's Bus (ADR 0014), with the
// failure queue every receiver has but Service's, whose Events may be lost
// (ADR 0037). Apps with a database declare theirs through
// `declareSubscriber` (`infra/database.ts`); Access, which has none,
// declares `AccessSubscriber` directly.

/** How long `<Name>FailedEvents` keeps an Event: SQS's longest, 14 days. */
const failedEventRetention = 14 * 24 * 60 * 60;

/**
 * `<Name>Subscriber`: a Lambda on `bus` for Events whose `source` is one of
 * `sources`, and, given `detailTypes`, whose `detail-type` is one of those,
 * made from `fn` (its handler, links, environment, and so on).
 *
 * Events that fail for good go to `<Name>FailedEvents`, a standard queue
 * kept 14 days for inspection: it's both the rule target's DLQ, after
 * EventBridge's default 24 h and 185 attempts, and the Lambda's on-failure
 * destination, after Lambda's default 2 retries.
 *
 * With `failedEvents: false`, there's no queue: an Event that fails for
 * good, after the same retries, is dropped. For Events whose loss is
 * acceptable, such as the Shell's Page views (ADR 0037).
 */
export function declareBusSubscriber(
  name: string,
  {
    bus,
    sources,
    detailTypes,
    failedEvents: keepsFailedEvents = true,
    ...fn
  }: {
    bus: sst.aws.Bus;
    sources: string[];
    detailTypes?: string[];
    failedEvents?: boolean;
  } & Pick<
    sst.aws.FunctionArgs,
    "handler" | "vpc" | "link" | "timeout" | "environment" | "concurrency"
  >,
) {
  const pattern = {
    source: sources,
    ...(detailTypes ? { detailType: detailTypes } : {}),
  };

  if (!keepsFailedEvents) {
    const subscriber = bus.subscribe(
      `${name}Subscriber`,
      // Lambda's default, as with a queue.
      { ...fn, retries: 2 },
      { pattern },
    );
    return { subscriber, failedEvents: undefined };
  }

  const failedEvents = new sst.aws.Queue(`${name}FailedEvents`, {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = failedEventRetention;
      },
    },
  });

  const subscriber = bus.subscribe(
    `${name}Subscriber`,
    {
      ...fn,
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
      pattern,
      transform: {
        target: (args) => {
          args.deadLetterConfig = { arn: failedEvents.arn };
        },
      },
    },
  );

  // Lets the rule put what it couldn't deliver on the queue.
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
              values: [subscriber.apply((s) => s.nodes.rule.arn)],
            },
          ],
        },
      ],
    }).json,
  });

  return { subscriber, failedEvents };
}
