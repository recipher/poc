import type {
  Conversation,
  ConversationStore,
  Message,
  Replying,
  StoredProposal,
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
  const proposals = new Map<string, StoredProposal[]>();
  const replying = new Map<string, Replying>();
  /** Changes the Proposal `id` where `fits` holds: false where it doesn't. */
  const changeProposal = (
    conversationId: string,
    id: string,
    fits: (proposal: StoredProposal) => boolean,
    change: (proposal: StoredProposal) => StoredProposal,
  ) => {
    const kept = proposals.get(conversationId) ?? [];
    const found = kept.find((each) => each.id === id);
    if (!found || !fits(found)) return false;
    proposals.set(
      conversationId,
      kept.map((each) => (each === found ? change(found) : each)),
    );
    return true;
  };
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
      proposals.delete(id);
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
    async addToolCall(userSub, conversationId, call) {
      if (!owned(userSub, conversationId)) return false;
      toolCalls.set(conversationId, [
        ...(toolCalls.get(conversationId) ?? []),
        call,
      ]);
      return true;
    },
    async toolCalls(conversationId) {
      return [...(toolCalls.get(conversationId) ?? [])];
    },
    async addProposal(userSub, conversationId, proposal) {
      if (!owned(userSub, conversationId)) return false;
      proposals.set(conversationId, [
        ...(proposals.get(conversationId) ?? []),
        proposal,
      ]);
      return true;
    },
    async proposals(conversationId) {
      return [...(proposals.get(conversationId) ?? [])];
    },
    async endProposal(conversationId, id, state) {
      return changeProposal(
        conversationId,
        id,
        (proposal) => proposal.state === "to confirm",
        (proposal) => ({ ...proposal, state }),
      );
    },
    async askProposal(conversationId, from, asked) {
      return changeProposal(
        conversationId,
        from.id,
        (proposal) =>
          proposal.state === from.state && proposal.asked === from.asked,
        (proposal) => {
          const asking: StoredProposal = {
            ...proposal,
            state: "asking",
            asked,
          };
          delete asking.outcome;
          return asking;
        },
      );
    },
    async settleProposal(conversationId, id, asked, outcome) {
      return changeProposal(
        conversationId,
        id,
        (proposal) => proposal.state === "asking" && proposal.asked === asked,
        (proposal) => ({ ...proposal, state: outcome.state, outcome }),
      );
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
