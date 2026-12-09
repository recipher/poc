import { assistantConversationsLoader } from "../lib/assistant.server";

/**
 * `GET /assistant/conversations`: the User's Conversations, newest first
 * (`@poc/assistant`'s `conversationsLoader`).
 */
export const loader = assistantConversationsLoader;
