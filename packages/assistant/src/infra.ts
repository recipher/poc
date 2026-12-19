/**
 * What `infra/` needs from the Assistant, free of dependencies so SST's
 * config can import it: the table's definition, and the Shell's
 * environment, its names and its defaults.
 */

export type AssistantModelKind = "fake" | "bedrock";

/**
 * The defaults: the Shell's timeout, in ms; the Daily limit, in US dollars
 * of model spend a day, on a personal stage; the Conversation cap, in input
 * tokens; and how long the fake model waits before each delta, in ms.
 */
export const assistantDefaults = {
  timeoutMs: 120_000,
  dailyLimitUsd: 0.25,
  conversationCapTokens: 100_000,
  fakeDelayMs: 30,
} as const;

/**
 * The application inference profiles, by name, one for each model the
 * Assistant runs on: made by hand, once per account.
 */
export const assistantProfiles = {
  haiku: "poc-assistant-haiku",
  sonnet: "poc-assistant-sonnet",
} as const;

/**
 * What a stage runs the Assistant on: its application inference profile,
 * by name, and its Daily limit, in US dollars. Sonnet at $1 on production
 * and `qa`; Haiku at the default on every other stage, the personal ones.
 */
export function assistantStage(stage: string): {
  profileName: string;
  dailyLimitUsd: number;
} {
  return stage === "production" || stage === "qa"
    ? { profileName: assistantProfiles.sonnet, dailyLimitUsd: 1 }
    : {
        profileName: assistantProfiles.haiku,
        dailyLimitUsd: assistantDefaults.dailyLimitUsd,
      };
}

/**
 * The Shell's Assistant environment: the one place each variable is
 * described. `infra/assistant.ts` sets it on a stage (and under `sst dev`),
 * `infra/local-assistant.ts` in e2e, and the Shell's
 * `app/lib/assistant.server.ts` reads it. Every value is a string; a
 * number that's unset or not positive falls back to `assistantDefaults`.
 */
export interface AssistantEnvironment {
  /** The Conversations' table. Unset, the Assistant's routes answer 503. */
  ASSISTANT_TABLE: string;
  /**
   * DynamoDB Local's endpoint, in e2e, where the Shell makes the table if
   * it's missing. Never `AWS_ENDPOINT_URL_DYNAMODB`, which e2e points at
   * its stub for the sign-out record.
   */
  ASSISTANT_DYNAMODB_ENDPOINT?: string;
  /**
   * `bedrock` on a stage, `fake` in e2e. Anything else, or Bedrock without
   * its profile and model id, and the routes answer 503.
   */
  ASSISTANT_MODEL: AssistantModelKind;
  /** The stage's application inference profile, which Bedrock is called through. */
  ASSISTANT_PROFILE_ARN?: string;
  /**
   * The profile's foundation model's id (`anthropic.claude-haiku-…`),
   * saved with each reply. It names the family the price table goes by.
   */
  ASSISTANT_MODEL_ID?: string;
  /** How long the fake model waits before each delta, in ms. */
  ASSISTANT_FAKE_DELAY_MS?: string;
  /** The Shell's `server.timeout`, in ms: the reply route's `timeoutMs`. */
  ASSISTANT_TIMEOUT_MS?: string;
  /** The Daily limit, in US dollars of model spend a day. */
  ASSISTANT_DAILY_LIMIT_USD?: string;
  /** The Conversation cap, in input tokens, cached ones included. */
  ASSISTANT_CONVERSATION_CAP_TOKENS?: string;
}

/** The index of Conversations by when each was last used. */
export const updatedIndex = "byUpdated";

/**
 * The Assistant's one table (ADR 0040), in the shape `sst.aws.Dynamo`
 * takes, so infra and the local table are made from the same definition.
 *
 * - A Conversation is `pk = USER#<sub>`, `sk = CONV#<id>`.
 * - A message is `pk = CONV#<id>`, `sk = MSG#<ulid>`.
 * - `byUpdated` (`updatedIndex`) lists a User's Conversations newest first:
 *   only Conversation items have `updated`, so it holds nothing else.
 * - `expiresAt` (epoch seconds) is the TTL, for the items that expire.
 */
export const assistantTable = {
  fields: { pk: "string", sk: "string", updated: "string" },
  primaryIndex: { hashKey: "pk", rangeKey: "sk" },
  globalIndexes: { [updatedIndex]: { hashKey: "pk", rangeKey: "updated" } },
  ttl: "expiresAt",
} as const;
