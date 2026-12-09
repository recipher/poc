import {
  assistantConversationAction,
  assistantConversationLoader,
} from "../lib/assistant.server";

/**
 * `GET /assistant/conversations/:id`: one of the User's Conversations, and
 * whether a reply is in flight for it (`@poc/assistant`'s
 * `conversationLoader`). `DELETE` deletes it for good
 * (`conversationAction`).
 */
export const loader = assistantConversationLoader;
export const action = assistantConversationAction;
