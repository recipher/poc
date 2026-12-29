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

type Environment = Partial<Record<keyof AssistantEnvironment, string>>;

function positive(value: string | undefined, fallback: number): number {
  const number = Number(value);
  return value?.trim() && Number.isFinite(number) && number > 0
    ? number
    : fallback;
}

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

/** Only these Apps' addresses may be links in an Assistant reply. */
export function navigable(visible: VisibleApps): AppSlug[] {
  return apps.filter((app) => isVisible(app, visible)).map((app) => app.slug);
}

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

export const assistantRepliesAction = onAssistant("replies");
export const assistantStopAction = onAssistant("stop");
export const assistantConversationsLoader = onAssistant("conversations");
export const assistantConversationLoader = onAssistant("conversation");
export const assistantConversationAction = onAssistant("deleteConversation");
export const assistantCancelProposalAction = onAssistant("cancelProposal");
export const assistantConfirmProposalAction = onAssistant("confirmProposal");
