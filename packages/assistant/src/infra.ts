/** Must stay dependency-free so SST's config can import it. */

export type AssistantModelKind = "fake" | "bedrock";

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

/** Unset or non-positive numeric values fall back to `assistantDefaults`. */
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
  ASSISTANT_PROFILE_ARN?: string;
  /** Foundation model id (`anthropic.claude-haiku-…`); names the family the price table goes by. */
  ASSISTANT_MODEL_ID?: string;
  ASSISTANT_FAKE_DELAY_MS?: string;
  ASSISTANT_TIMEOUT_MS?: string;
  ASSISTANT_DAILY_LIMIT_USD?: string;
  /** Includes cached input tokens. */
  ASSISTANT_CONVERSATION_CAP_TOKENS?: string;
}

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
