// `FilesScanResultsSubscriber`: ends each Transfer's Checking (ADR 0112), on
// deployed stages alone. GuardDuty puts its answers on the account's default
// bus, which every stage shares, so this stage's rule takes those about its
// own bucket. Declared as `infra/subscriber.ts` declares `FilesSubscriber`,
// but for its bus and its sizes.
import { mappingTags } from "@poc/auth/infra";
import type { platformMaintenance } from "@poc/auth/platform-links";

import {
  guardDutySource,
  scanResultDetailType,
} from "../app/data/guardduty.server";
import { type FilesNetwork, rdsCertificates } from "./database";
import type { FilesStorage } from "./storage";

/** SQS's longest, in seconds: 14 days. */
const messageRetention = 14 * 24 * 60 * 60;

/**
 * How long one run may take. Files' own check of a Transfer stops itself at 2
 * minutes (`ownCheckLimit`), and the database and FGA follow. A run cut short
 * would leave a slow Transfer Checking for good.
 */
const timeout = "5 minutes";

/**
 * How long a message handed to the Lambda stays hidden from it, and so how
 * long one that failed waits: six times its timeout, as AWS advises. The
 * delayed checks at 15 and 30 minutes are messages of their own, so neither
 * waits for it.
 */
const visibilityTimeout = "30 minutes";

/** How many times a message is tried before `FilesFailedScanResults` has it. */
const maxReceiveCount = 5;

/**
 * How many run at once, each holding a connection to Files' cluster and for
 * up to 5 minutes. A Transfer of 20 files brings 20 messages together.
 */
const maximumConcurrency = 10;

/**
 * `FilesScanResults`, a queue of GuardDuty's answers and of the delayed checks
 * Files puts there itself, the rule that fills it, and the Lambda it feeds,
 * as `files_app` in Files' network (`db/scan-results.handler`). It's a
 * standard queue, as a FIFO one takes no delay for each message.
 *
 * It's linked to `bus` to announce what it did to each Transfer (ADR 0117).
 *
 * What fails for good goes to `FilesFailedScanResults`, as does an answer the
 * rule couldn't deliver. `npm run maintenance` pauses the Lambda by its
 * mapping, as it does `FilesSubscriber`.
 *
 * It returns what Files' server is given, to ask for a delayed check.
 */
export function declareScanResults({
  storage: { link, deployed },
  database,
  fga,
  bus,
  network,
  migration,
  maintenance,
}: {
  storage: FilesStorage;
  database: sst.Linkable<object>;
  /** `FilesFga`, to say who can open a Transfer. */
  fga: sst.Linkable<object>;
  /** The platform's, with only `events:PutEvents`: `platformBus()`'s. */
  bus: sst.Linkable<object>;
  network?: FilesNetwork;
  migration?: $util.Input<string>;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  if (!deployed || !network) return undefined;

  const failed = new sst.aws.Queue("FilesFailedScanResults", {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = messageRetention;
      },
    },
  });
  const results = new sst.aws.Queue("FilesScanResults", {
    visibilityTimeout,
    dlq: { queue: failed.arn, retry: maxReceiveCount },
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = messageRetention;
      },
    },
  });

  // With no `eventBusName`, on the default bus.
  const rule = new aws.cloudwatch.EventRule("FilesScanResultsRule", {
    namePrefix: `${$app.name}-${$app.stage}-scans-`,
    description: "GuardDuty's answers about this stage's files",
    eventPattern: $output(deployed.bucket).apply((bucket) =>
      JSON.stringify({
        source: [guardDutySource],
        "detail-type": [scanResultDetailType],
        detail: { s3ObjectDetails: { bucketName: [bucket] } },
      }),
    ),
  });

  // Lets this rule, and no other, put messages on `queue`:
  // https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-use-resource-based.html
  const fromTheRule = (name: string, queue: sst.aws.Queue) =>
    new aws.sqs.QueuePolicy(name, {
      queueUrl: queue.url,
      policy: $resolve([queue.arn, rule.arn]).apply(([queueArn, ruleArn]) =>
        JSON.stringify({
          Version: "2012-10-17",
          Statement: [
            {
              Sid: "FromTheRule",
              Effect: "Allow",
              Principal: { Service: "events.amazonaws.com" },
              Action: "sqs:SendMessage",
              Resource: queueArn,
              Condition: { ArnEquals: { "aws:SourceArn": ruleArn } },
            },
          ],
        }),
      ),
    });
  const policies = [
    fromTheRule("FilesScanResultsPolicy", results),
    fromTheRule("FilesFailedScanResultsPolicy", failed),
  ];

  // The event as it came: the handler reads its envelope.
  new aws.cloudwatch.EventTarget(
    "FilesScanResultsTarget",
    {
      rule: rule.name,
      arn: results.arn,
      deadLetterConfig: { arn: failed.arn },
    },
    { dependsOn: policies },
  );

  const subscriber = new sst.aws.Function("FilesScanResultsSubscriber", {
    handler: "db/scan-results.handler",
    vpc: network,
    link: [database, link, fga, bus],
    timeout,
    environment: {
      ...rdsCertificates,
      ...(migration ? { FILES_DATABASE_MIGRATION: migration } : {}),
      ...maintenance.environment,
      FILES_SCAN_RESULTS_QUEUE_URL: results.url,
    },
    permissions: $output(deployed.access).apply((access) => [
      ...maintenance.permissions,
      ...access.scanResults,
      {
        actions: [
          "sqs:ChangeMessageVisibility",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:ReceiveMessage",
          "sqs:SendMessage",
        ],
        resources: [results.arn],
      },
      // IAM can't narrow this one to a bucket or a plan. GuardDuty scans as
      // the plan's own role, and its answer goes to the default bus alone:
      // https://servicereference.us-east-1.amazonaws.com/v1/guardduty/guardduty.json
      { actions: ["guardduty:SendObjectMalwareScan"], resources: ["*"] },
    ]),
  });

  new aws.lambda.EventSourceMapping(
    "FilesScanResultsEventSourceMapping",
    {
      eventSourceArn: results.arn,
      functionName: subscriber.arn,
      // Messages in a batch would share one run's time.
      batchSize: 1,
      functionResponseTypes: ["ReportBatchItemFailures"],
      scalingConfig: { maximumConcurrency },
      // How `npm run maintenance` finds it on the stage.
      tags: {
        [mappingTags.stage]: $app.stage,
        [mappingTags.subscriber]: "FilesScanResultsSubscriber",
      },
    },
    // Paused and resumed by `npm run maintenance` alone (ADR 0048).
    { ignoreChanges: ["enabled"] },
  );

  // For `npm run storage:check` alone, under `sst shell`. It grants nothing.
  new sst.Linkable("FilesStorageCheck", {
    properties: {
      keyArn: deployed.keyArn,
      planId: deployed.planId,
      ruleName: rule.name,
      logGroup: subscriber.nodes.logGroup.apply((group) => group!.name),
    },
  });

  return {
    environment: { FILES_SCAN_RESULTS_QUEUE_URL: results.url },
    permissions: [{ actions: ["sqs:SendMessage"], resources: [results.arn] }],
  };
}
