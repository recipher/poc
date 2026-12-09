import {
  conversationLoader,
  conversationsLoader,
  createLocalTable,
  dynamoClient,
  dynamoConversationStore,
  fakeModel,
  repliesAction,
} from "@poc/assistant/server";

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
  return {
    ready,
    replies: repliesAction({ store, model }),
    conversations: conversationsLoader({ store }),
    conversation: conversationLoader({ store }),
  };
}

let assistant: ReturnType<typeof assistantFromEnvironment> | null = null;

/** The process's one Assistant, or none where it isn't configured. */
function shellAssistant() {
  if (assistant === null) assistant = assistantFromEnvironment();
  return assistant;
}

type ActionArgs = Parameters<ReturnType<typeof repliesAction>>[0];

/** `POST /assistant/replies`, on the Shell's real dependencies. */
export async function assistantRepliesAction(
  args: ActionArgs,
): Promise<Response> {
  const configured = shellAssistant();
  if (!configured) return new Response(null, { status: 503 });
  await configured.ready;
  return configured.replies(args);
}

type LoaderArgs = Parameters<ReturnType<typeof conversationLoader>>[0];

/** `GET /assistant/conversations`, on the Shell's real dependencies. */
export async function assistantConversationsLoader(
  args: LoaderArgs,
): Promise<Response> {
  const configured = shellAssistant();
  if (!configured) return new Response(null, { status: 503 });
  await configured.ready;
  return configured.conversations(args);
}

/** `GET /assistant/conversations/:id`, on the Shell's real dependencies. */
export async function assistantConversationLoader(
  args: LoaderArgs,
): Promise<Response> {
  const configured = shellAssistant();
  if (!configured) return new Response(null, { status: 503 });
  await configured.ready;
  return configured.conversation(args);
}
