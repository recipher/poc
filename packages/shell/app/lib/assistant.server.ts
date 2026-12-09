import {
  conversationLoader,
  conversationsLoader,
  createLocalTable,
  defaultLimits,
  dynamoClient,
  dynamoConversationStore,
  fakeModel,
  type Limits,
  repliesAction,
  stopAction,
} from "@poc/assistant/server";

/**
 * The stage's limits, the same for every User: `ASSISTANT_DAILY_LIMIT_USD`
 * (the Daily limit, in dollars a day) and
 * `ASSISTANT_CONVERSATION_CAP_TOKENS` (the Conversation cap, in input
 * tokens). Unset or not a positive number, each falls back to the default
 * for every stage but production: $0.25 and 100,000.
 */
export function limitsFromEnvironment(
  env: Record<string, string | undefined> = process.env,
): Limits {
  const positive = (value: string | undefined, fallback: number) => {
    const number = Number(value);
    return value?.trim() && Number.isFinite(number) && number > 0
      ? number
      : fallback;
  };
  return {
    dailyLimit: positive(
      env.ASSISTANT_DAILY_LIMIT_USD,
      defaultLimits.dailyLimit,
    ),
    conversationCap: positive(
      env.ASSISTANT_CONVERSATION_CAP_TOKENS,
      defaultLimits.conversationCap,
    ),
  };
}

/**
 * The Assistant's real dependencies, from the environment, made on first
 * use:
 *
 * - `ASSISTANT_TABLE`, the Conversations' table. Unset, the Assistant's
 *   routes answer 503.
 * - `ASSISTANT_DYNAMODB_ENDPOINT`, DynamoDB Local's endpoint, under `sst
 *   dev` and e2e: the table is made there if it's missing.
 * - `ASSISTANT_MODEL=fake`, the fake model, with `ASSISTANT_FAKE_DELAY_MS`
 *   between its deltas.
 * - The limits, as `limitsFromEnvironment` reads them.
 */
function assistantFromEnvironment() {
  const tableName = process.env.ASSISTANT_TABLE;
  if (!tableName) return undefined;
  if (process.env.ASSISTANT_MODEL !== "fake") return undefined;
  const endpoint = process.env.ASSISTANT_DYNAMODB_ENDPOINT;
  const client = dynamoClient(endpoint);
  const ready = endpoint
    ? createLocalTable(client, tableName)
    : Promise.resolve();
  const store = dynamoConversationStore(client, tableName);
  const model = fakeModel({
    delayMs: Number(process.env.ASSISTANT_FAKE_DELAY_MS ?? 30),
  });
  const limits = limitsFromEnvironment();
  return {
    ready,
    replies: repliesAction({ store, model, limits }),
    stop: stopAction({ store }),
    conversations: conversationsLoader({ store, limits }),
    conversation: conversationLoader({ store }),
  };
}

let assistant: ReturnType<typeof assistantFromEnvironment> | null = null;

/** The process's one Assistant, or none where it isn't configured. */
function shellAssistant() {
  if (assistant === null) assistant = assistantFromEnvironment();
  return assistant;
}

type Assistant = NonNullable<ReturnType<typeof assistantFromEnvironment>>;

/** The process's Assistant once it's ready, or none where it isn't configured. */
async function readyAssistant(): Promise<Assistant | undefined> {
  const configured = shellAssistant();
  await configured?.ready;
  return configured;
}

const unconfigured = () => new Response(null, { status: 503 });

/** `POST /assistant/replies`, on the Shell's real dependencies. */
export async function assistantRepliesAction(
  args: Parameters<Assistant["replies"]>[0],
): Promise<Response> {
  const assistant = await readyAssistant();
  return assistant ? assistant.replies(args) : unconfigured();
}

/** `POST /assistant/replies/stop`, on the Shell's real dependencies. */
export async function assistantStopAction(
  args: Parameters<Assistant["stop"]>[0],
): Promise<Response> {
  const assistant = await readyAssistant();
  return assistant ? assistant.stop(args) : unconfigured();
}

/** `GET /assistant/conversations/:id`, on the Shell's real dependencies. */
export async function assistantConversationLoader(
  args: Parameters<Assistant["conversation"]>[0],
): Promise<Response> {
  const assistant = await readyAssistant();
  return assistant ? assistant.conversation(args) : unconfigured();
}

/** `GET /assistant/conversations`, on the Shell's real dependencies. */
export async function assistantConversationsLoader(
  args: Parameters<Assistant["conversations"]>[0],
): Promise<Response> {
  const assistant = await readyAssistant();
  return assistant ? assistant.conversations(args) : unconfigured();
}
