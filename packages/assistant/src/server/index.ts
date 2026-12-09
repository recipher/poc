/**
 * The Assistant's server side, for the Shell's thin route modules and, in
 * time, infra: the route handler factories, the Conversation store, the
 * model interface and its fake, and the system prompt.
 */
export { dynamoClient } from "./client.ts";
export {
  conversationLoader,
  type ConversationOptions,
} from "./conversation.ts";
export {
  cannedReply,
  fakeModel,
  type FakeModel,
  fakeModelId,
  type FakeModelOptions,
} from "./fake-model.ts";
export type { Model, ModelEvent, ModelRequest, Turn } from "./model.ts";
export { contextLine, systemPrompt } from "./prompt.ts";
export {
  pingEveryMs,
  repliesAction,
  type RepliesOptions,
  shellTimeoutMs,
  stopCheckEveryMs,
} from "./replies.ts";
export { stopAction, type StopOptions } from "./stop.ts";
export {
  type AssistantMessage,
  type Conversation,
  type ConversationStore,
  dynamoConversationStore,
  type Message,
  type Replying,
  type Usage,
  type UserMessage,
} from "./store.ts";
export { assistantTable, createLocalTable } from "./table.ts";
