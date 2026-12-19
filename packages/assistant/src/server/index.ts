/**
 * The Assistant's server side, for the Shell's thin route modules: the
 * route handler factories, the Conversation store, the model interface,
 * its Bedrock adapter and its fake, the limits and prices, and the system
 * prompt. What `infra/` needs is `../infra.ts`.
 */
export {
  bedrockModel,
  type BedrockModelOptions,
  maxReplyTokens,
} from "./bedrock-model.ts";
export { dynamoClient } from "./client.ts";
export {
  cannedReply,
  directivesIn,
  fakeModel,
  type FakeModel,
  fakeModelId,
  type FakeModelOptions,
  type FakeStep,
  type FakeToolCall,
  type FakeToolResult,
  reportOf,
} from "./fake-model.ts";
export { type Navigation } from "./links.ts";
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
export type {
  Model,
  ModelEvent,
  ModelRequest,
  ModelTool,
  ModelToolCall,
  ModelToolResult,
  Turn,
} from "./model.ts";
export {
  conversationAction,
  conversationLoader,
  conversationsLoader,
  type ConversationsOptions,
} from "./conversations.ts";
export { contextLine, systemPrompt } from "./prompt.ts";
export {
  cancelProposalAction,
  type ConfirmProposalOptions,
  confirmProposalAction,
  type ProposalsOptions,
} from "./proposals.ts";
export {
  pingEveryMs,
  repliesAction,
  type RepliesOptions,
  shellTimeoutMs,
  stopCheckEveryMs,
} from "./replies.ts";
export { signInAgainReply } from "./reply-tools.ts";
export { stopAction, type StopOptions } from "./stop.ts";
export {
  type AssistantMessage,
  type Conversation,
  type ConversationStore,
  dynamoConversationStore,
  type Message,
  type Replying,
  type StoredProposal,
  type StoredToolCall,
  type Usage,
  type UserMessage,
} from "./store.ts";
export { assistantTable, createLocalTable } from "./table.ts";
export { sentenceFor, toldOf } from "./tool-calls.ts";
export {
  type GatheredTools,
  type OfferedTool,
  offeredName,
  type ToolGathererOptions,
  toolListCacheMs,
  toolListWaitMs,
  toolNameLimit,
} from "./tools.ts";
