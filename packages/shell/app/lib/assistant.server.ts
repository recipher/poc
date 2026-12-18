import {
  assistantDefaults,
  type AssistantEnvironment,
} from "@poc/assistant/infra";
import {
  bedrockModel,
  conversationAction,
  conversationLoader,
  conversationsLoader,
  createLocalTable,
  dynamoClient,
  dynamoConversationStore,
  fakeModel,
  type Limits,
  type Model,
  repliesAction,
  stopAction,
} from "@poc/assistant/server";
import { type AppSlug, toolApps } from "@poc/chrome/apps";
import { httpAppTools } from "@poc/tools/client";

import { appUrl } from "./apps.server";

/** The environment as the Assistant reads it: any variable may be unset. */
type Environment = Partial<Record<keyof AssistantEnvironment, string>>;

/** `value` as a positive number, or `fallback`. */
function positive(value: string | undefined, fallback: number): number {
  const number = Number(value);
  return value?.trim() && Number.isFinite(number) && number > 0
    ? number
    : fallback;
}

/**
 * The stage's limits, the same for every User, from its environment
 * (`AssistantEnvironment` in `@poc/assistant/infra`), each falling back to
 * its default where it's unset or not a positive number. The one place the
 * defaults are applied.
 */
export function limitsFromEnvironment(env: Environment = process.env): Limits {
  return {
    dailyLimit: positive(
      env.ASSISTANT_DAILY_LIMIT_USD,
      assistantDefaults.dailyLimitUsd,
    ),
    conversationCap: positive(
      env.ASSISTANT_CONVERSATION_CAP_TOKENS,
      assistantDefaults.conversationCapTokens,
    ),
  };
}

/**
 * The Assistant's real dependencies, from the environment
 * (`AssistantEnvironment` in `@poc/assistant/infra` says what each
 * variable holds), made on first use: none where it isn't configured.
 */
function assistantFromEnvironment(env: Environment = process.env) {
  const tableName = env.ASSISTANT_TABLE;
  if (!tableName) return undefined;
  const model = modelFromEnvironment(env);
  if (!model) return undefined;
  const endpoint = env.ASSISTANT_DYNAMODB_ENDPOINT;
  const client = dynamoClient(endpoint);
  const ready = endpoint
    ? createLocalTable(client, tableName)
    : Promise.resolve();
  const store = dynamoConversationStore(client, tableName);
  const limits = limitsFromEnvironment(env);
  return {
    ready,
    replies: repliesAction({
      store,
      model,
      limits,
      timeoutMs: positive(
        env.ASSISTANT_TIMEOUT_MS,
        assistantDefaults.timeoutMs,
      ),
      // The Apps flagged `tools` in `@poc/chrome`, each asked for its Tools
      // at its own address, where it has one on this stage.
      tools: {
        apps: toolApps,
        client: httpAppTools({ urlOf: (app) => appUrl(app as AppSlug) }),
      },
    }),
    stop: stopAction({ store }),
    conversations: conversationsLoader({ store, limits }),
    conversation: conversationLoader({ store, limits }),
    deleteConversation: conversationAction({ store }),
  };
}

function modelFromEnvironment(env: Environment): Model | undefined {
  if (env.ASSISTANT_MODEL === "fake") {
    return fakeModel({
      delayMs: positive(
        env.ASSISTANT_FAKE_DELAY_MS,
        assistantDefaults.fakeDelayMs,
      ),
    });
  }
  if (
    env.ASSISTANT_MODEL === "bedrock" &&
    env.ASSISTANT_PROFILE_ARN &&
    env.ASSISTANT_MODEL_ID
  ) {
    return bedrockModel({
      profileArn: env.ASSISTANT_PROFILE_ARN,
      modelId: env.ASSISTANT_MODEL_ID,
    });
  }
  return undefined;
}

type Assistant = NonNullable<ReturnType<typeof assistantFromEnvironment>>;
type Route = Exclude<keyof Assistant, "ready">;

let assistant: Assistant | undefined | null = null;

/**
 * The Assistant's handler for `route`, on the Shell's real dependencies:
 * it waits for the process's one Assistant to be ready, and answers 503
 * where it isn't configured.
 */
function onAssistant<R extends Route>(route: R) {
  return async (args: Parameters<Assistant[R]>[0]): Promise<Response> => {
    if (assistant === null) assistant = assistantFromEnvironment();
    if (!assistant) return new Response(null, { status: 503 });
    await assistant.ready;
    const handler = assistant[route] as (
      args: Parameters<Assistant[R]>[0],
    ) => Promise<Response>;
    return handler(args);
  };
}

/** `POST /assistant/replies`. */
export const assistantRepliesAction = onAssistant("replies");
/** `POST /assistant/replies/stop`. */
export const assistantStopAction = onAssistant("stop");
/** `GET /assistant/conversations`. */
export const assistantConversationsLoader = onAssistant("conversations");
/** `GET /assistant/conversations/:id`. */
export const assistantConversationLoader = onAssistant("conversation");
/** `DELETE /assistant/conversations/:id`. */
export const assistantConversationAction = onAssistant("deleteConversation");
