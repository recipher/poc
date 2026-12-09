import { assistantConversationLoader } from "../lib/assistant.server";

/**
 * `GET /assistant/conversations/:id`: one of the User's Conversations, and
 * whether a reply is in flight for it (`@poc/assistant`'s
 * `conversationLoader`).
 */
export const loader = assistantConversationLoader;
