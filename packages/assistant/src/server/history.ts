import type { Turn } from "./model.ts";
import { contextLine } from "./prompt.ts";
import type { Message } from "./store.ts";

/**
 * A Conversation's messages as the model sees them: each User message after
 * its context line. A reply that failed or timed out is left out, as is an
 * empty one, so the User's messages either side of it join into one turn.
 */
export function turnsOf(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    if (
      message.role === "assistant" &&
      (message.text === "" ||
        message.endReason === "failed" ||
        message.endReason === "timed out")
    ) {
      continue;
    }
    const text =
      message.role === "user"
        ? `${contextLine(message)}\n${message.text}`
        : message.text;
    const last = turns.at(-1);
    if (last?.role === message.role) last.text += `\n\n${text}`;
    else turns.push({ role: message.role, text });
  }
  return turns;
}
