// The Assistant's AWS resources (ADR 0040): the Shell's table of
// Conversations, and its grant to call Claude on Bedrock through the stage's
// application inference profile. The profiles and the Budgets alerts are
// made by hand, once per account (`packages/assistant/README.md`): this
// module looks the stage's profile up by name, and the deploy fails if it's
// missing. Real AWS even under `sst dev`, where it's the personal stage's
// own table and the developer's credentials. The daily `AssistantExpiry`
// job deletes Conversations past their days.

import {
  assistantDefaults,
  type AssistantEnvironment,
  type AssistantModelKind,
  assistantStage,
  assistantTable,
  updatedIndex,
} from "@poc/assistant/infra";

import { maintenanceServer } from "./maintenance";

const production = $app.stage === "production";

/**
 * The Shell's server timeout, in seconds: the longest a reply may run.
 * SST uses it as CloudFront's read timeout too, whose default quota is at
 * most 120 s.
 */
export const shellTimeoutSeconds = assistantDefaults.timeoutMs / 1000;

/**
 * The stage's application inference profile, copied from the `eu.` system
 * profile, and its Daily limit, in US dollars: Sonnet at $1 on production
 * and `qa`, Haiku at the default on every other stage.
 */
const { profileName, dailyLimitUsd } = assistantStage($app.stage);

/**
 * `AssistantTable`: on-demand, encrypted with an AWS-owned key, and with
 * point-in-time recovery on `qa` and production only (SST turns it on
 * everywhere).
 */
const table = new sst.aws.Dynamo("AssistantTable", {
  ...assistantTable,
  transform: {
    table: (args) => {
      args.billingMode = "PAY_PER_REQUEST";
      args.serverSideEncryption = { enabled: false };
      args.pointInTimeRecovery = {
        enabled: production || $app.stage === "qa",
      };
    },
  },
});

/** The stage's profile, with the models it routes to, one per Region. */
const profile = aws.bedrock
  .getInferenceProfilesOutput({ type: "APPLICATION" })
  .apply(({ inferenceProfileSummaries }) => {
    const found = inferenceProfileSummaries.find(
      (summary) => summary.inferenceProfileName === profileName,
    );
    if (!found?.models.length) {
      throw new Error(
        `No application inference profile ${profileName} here: make it ` +
          "by hand, as packages/assistant/README.md says.",
      );
    }
    return {
      arn: found.inferenceProfileArn,
      modelArns: found.models.map((model) => model.modelArn),
    };
  });

/**
 * The model saved with each reply, and priced by: the profile's underlying
 * foundation model, as `anthropic.claude-haiku-…`. The price table picks
 * its prices by the family the id names, `haiku` or `sonnet`, so it's the
 * model's id rather than the profile's ARN, which names neither.
 */
const modelId = profile.modelArns.apply((arns) => arns[0].split("/").at(-1)!);

/**
 * What the Shell's server may do with the table: no scans, and nothing to
 * the table itself.
 */
const tableActions = [
  "dynamodb:BatchWriteItem",
  "dynamodb:ConditionCheckItem",
  "dynamodb:DeleteItem",
  "dynamodb:GetItem",
  "dynamodb:PutItem",
  "dynamodb:Query",
  "dynamodb:UpdateItem",
];

/**
 * `Assistant`: the Shell's grants, in place of the table's own link, which
 * would grant `dynamodb:*`. Bedrock streaming is granted on the stage's
 * profile and the foundation models it routes to in each `eu.` Region,
 * and nothing else. The values the Shell reads are its environment
 * (`assistantEnvironment`), as DynamoDB Local's are in e2e.
 */
export const assistantLink = new sst.Linkable("Assistant", {
  properties: {},
  include: [
    sst.aws.permission({
      actions: tableActions,
      resources: [table.arn, $interpolate`${table.arn}/index/*`],
    }),
    sst.aws.permission({
      actions: ["bedrock:InvokeModelWithResponseStream"],
      resources: profile.apply(({ arn, modelArns }) => [arn, ...modelArns]),
    }),
  ],
});

/**
 * `AssistantExpiry`: deletes each Conversation past its days (ADR 0040),
 * with all its items, daily, on every deployed stage. Under
 * `sst dev` there's none: the store hides such a Conversation all the same.
 * It may only read and delete: scan the index of Conversations, to find
 * them across Users, query a Conversation's items, and delete.
 */
if (!$dev) {
  /** The job's grants on the table, in place of its link's `dynamodb:*`. */
  const expiryGrants = new sst.Linkable("AssistantExpiryGrants", {
    properties: {},
    include: [
      sst.aws.permission({
        actions: ["dynamodb:Scan"],
        resources: [$interpolate`${table.arn}/index/${updatedIndex}`],
      }),
      sst.aws.permission({
        actions: ["dynamodb:Query", "dynamodb:DeleteItem"],
        resources: [table.arn],
      }),
    ],
  });
  new sst.aws.CronV2("AssistantExpiry", {
    schedule: "rate(1 day)",
    function: {
      handler: "packages/assistant/src/server/expiry.handler",
      link: [expiryGrants],
      // It deletes an item at a time, and a day's worth can be many.
      timeout: "15 minutes",
      // Reads the Maintenance switch, to skip its runs (ADR 0048).
      permissions: maintenanceServer.permissions,
      environment: {
        ...maintenanceServer.environment,
        ASSISTANT_TABLE: table.name,
      },
    },
  });
}

/**
 * The Shell's Assistant environment on a stage (`AssistantEnvironment`, in
 * `@poc/assistant/infra`, says what each variable holds).
 */
export const assistantEnvironment = {
  ASSISTANT_TABLE: table.name,
  ASSISTANT_MODEL: "bedrock" satisfies AssistantModelKind,
  ASSISTANT_PROFILE_ARN: profile.arn,
  ASSISTANT_MODEL_ID: modelId,
  ASSISTANT_TIMEOUT_MS: String(assistantDefaults.timeoutMs),
  ASSISTANT_DAILY_LIMIT_USD: String(dailyLimitUsd),
  ASSISTANT_CONVERSATION_CAP_TOKENS: String(
    assistantDefaults.conversationCapTokens,
  ),
} satisfies Partial<Record<keyof AssistantEnvironment, unknown>>;
