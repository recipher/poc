import { assistantStopAction } from "../lib/assistant.server";

/**
 * `POST /assistant/replies/stop`: stops the User's reply in flight, wherever
 * it runs (`@poc/assistant`'s `stopAction`).
 */
export const action = assistantStopAction;
