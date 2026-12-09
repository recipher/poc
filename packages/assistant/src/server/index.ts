/**
 * The Assistant's server side, for the Shell's thin route modules and, in
 * time, infra: the route handler factories, the Conversation store, the
 * model interface and its fake, and the system prompt.
 */
export { dynamoClient } from "./client.ts";
export {
  cannedReply,
  fakeModel,
  type FakeModel,
  fakeModelId,
  type FakeModelOptions,
} from "./fake-model.ts";
export { dailyLimitLoader, type DailyLimitOptions } from "./daily-limit.ts";
export {
  costOf,
  dailyLimitOf,
  dailyLimitSummary,
  defaultLimits,
  type Limits,
  type Price,
  priceOf,
  prices,
} from "./limits.ts";
export type { Model, ModelEvent, ModelRequest, Turn } from "./model.ts";
export {
  conversationLoader,
  conversationsLoader,
  type ConversationsOptions,
} from "./conversations.ts";
export { contextLine, systemPrompt } from "./prompt.ts";
export { pingEveryMs, repliesAction, type RepliesOptions } from "./replies.ts";
export {
  type AssistantMessage,
  type Conversation,
  type ConversationStore,
  dynamoConversationStore,
  type Message,
  type Usage,
  type UserMessage,
} from "./store.ts";
export { assistantTable, createLocalTable } from "./table.ts";
