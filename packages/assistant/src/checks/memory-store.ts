import type {
  Conversation,
  ConversationStore,
  Message,
  Replying,
  StoredToolCall,
} from "../server/store.ts";

/**
 * A Conversation store held in memory, for one reply of the live checks:
 * no table, and no Daily limit, since it counts no spend.
 */
export function memoryStore(): ConversationStore {
  const conversations = new Map<string, Conversation>();
  const messages = new Map<string, Message[]>();
  const toolCalls = new Map<string, StoredToolCall[]>();
  const replying = new Map<string, Replying>();
  const owned = (userSub: string, id: string) => {
    const found = conversations.get(id);
    return found?.userSub === userSub ? found : undefined;
  };
  const inFlight = (userSub: string, now: Date) => {
    const marker = replying.get(userSub);
    return marker && marker.expires > now ? marker : undefined;
  };

  return {
    async createConversation(conversation) {
      conversations.set(conversation.id, conversation);
    },
    async findConversation(userSub, id) {
      return owned(userSub, id);
    },
    async listConversations(userSub) {
      return [...conversations.values()]
        .filter((conversation) => conversation.userSub === userSub)
        .sort((a, b) => b.updated.localeCompare(a.updated));
    },
    async touchConversation(userSub, id, updated) {
      const found = owned(userSub, id);
      if (found) found.updated = updated;
      return found !== undefined;
    },
    async deleteConversation(userSub, id) {
      if (!owned(userSub, id)) return;
      conversations.delete(id);
      messages.delete(id);
      toolCalls.delete(id);
    },
    async addMessage(userSub, conversationId, message) {
      const found = owned(userSub, conversationId);
      if (!found) return false;
      found.updated = message.created;
      messages.set(conversationId, [
        ...(messages.get(conversationId) ?? []),
        message,
      ]);
      return true;
    },
    async messages(conversationId) {
      return [...(messages.get(conversationId) ?? [])];
    },
    async addToolCall(conversationId, call) {
      toolCalls.set(conversationId, [
        ...(toolCalls.get(conversationId) ?? []),
        call,
      ]);
    },
    async toolCalls(conversationId) {
      return [...(toolCalls.get(conversationId) ?? [])];
    },
    async dailySpend() {
      return 0;
    },
    async addDailySpend() {},
    async startReply(userSub, marker, now) {
      if (inFlight(userSub, now)) return false;
      replying.set(userSub, { ...marker, stop: false });
      return true;
    },
    async replying(userSub, now) {
      return inFlight(userSub, now);
    },
    async stopReply(userSub, now) {
      const marker = inFlight(userSub, now);
      if (marker) marker.stop = true;
    },
    async endReply(userSub, replyId) {
      if (replying.get(userSub)?.replyId === replyId) replying.delete(userSub);
    },
  };
}
