import { assistantRepliesAction } from "../lib/assistant.server";

/**
 * `POST /assistant/replies`: the User's message to the Assistant, answered
 * with the reply as it streams (`@poc/assistant`'s `repliesAction`).
 */
export const action = assistantRepliesAction;
