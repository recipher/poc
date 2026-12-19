import {
  assistantDefaults,
  type AssistantEnvironment,
} from "@poc/assistant/infra";
import {
  bedrockModel,
  cancelProposalAction,
  confirmProposalAction,
  conversationAction,
  conversationLoader,
  conversationsLoader,
  createLocalTable,
  dynamoClient,
  dynamoConversationStore,
  fakeModel,
  type Limits,
  type Model,
  type Navigation,
  repliesAction,
  stopAction,
} from "@poc/assistant/server";
import {
  apps,
  type AppSlug,
  isVisible,
  toolApps,
  type VisibleApps,
} from "@poc/chrome/apps";
import { visibleAppsOf } from "@poc/fga/react-router.server";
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
 * The Apps in a User's navigation, by slug, given the gated ones they see:
 * every App that isn't gated, the Shell header's included, and each gated App
 * among `visible`. Only these Apps' addresses may be links in a reply.
 */
export function navigable(visible: VisibleApps): AppSlug[] {
  return apps.filter((app) => isVisible(app, visible)).map((app) => app.slug);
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
  const navigation: Navigation = async (context) =>
    navigable(await visibleAppsOf(context));
  // Each App is asked at its own address, where it has one on this stage.
  const appTools = httpAppTools({ urlOf: (app) => appUrl(app as AppSlug) });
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
      navigation,
      // The Apps flagged `tools` in `@poc/chrome`.
      tools: { apps: toolApps, client: appTools },
    }),
    stop: stopAction({ store }),
    conversations: conversationsLoader({ store, limits }),
    conversation: conversationLoader({ store, limits, navigation }),
    deleteConversation: conversationAction({ store }),
    cancelProposal: cancelProposalAction({ store }),
    confirmProposal: confirmProposalAction({ store, client: appTools }),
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
/** `POST /assistant/proposals/cancel`. */
export const assistantCancelProposalAction = onAssistant("cancelProposal");
/** `POST /assistant/proposals/confirm`. */
export const assistantConfirmProposalAction = onAssistant("confirmProposal");
