import type { Message } from "./store.ts";

/**
 * A Conversation's messages without the replies Try again has taken the
 * place of: a reply straight after another, with no message of the User's
 * between, replaces it. The old reply and its tool calls stay stored, but
 * are no part of the model's history or of the transcript.
 */
export function withoutReplaced(messages: Message[]): Message[] {
  return messages.filter(
    (message, index) =>
      !(
        message.role === "assistant" &&
        messages[index + 1]?.role === "assistant"
      ),
  );
}
