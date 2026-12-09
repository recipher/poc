import { assistantConversationLoader } from "../lib/assistant.server";

/**
 * `GET /assistant/conversations/:id`: one of the User's Conversations, with
 * its messages (`@poc/assistant`'s `conversationLoader`).
 */
export const loader = assistantConversationLoader;
