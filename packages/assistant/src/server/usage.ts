import { costOf, inputTokensOf, lastInputOf } from "./limits.ts";
import { contextLine, systemPrompt } from "./prompt.ts";
import type { Message, Usage } from "./store.ts";

/** What a reply's model calls cost, each priced by its own input. */
export function costOfAll(modelId: string, usages: Usage[]): number {
  return usages.reduce((total, usage) => total + costOf(modelId, usage), 0);
}

/** A reply's usage: that of its every model call, added up. */
export function sum(usages: Usage[]): Usage {
  const total: Usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  for (const usage of usages) {
    total.input += usage.input;
    total.output += usage.output;
    total.cacheWrite += usage.cacheWrite;
    total.cacheRead += usage.cacheRead;
  }
  return total;
}

/** About how many tokens `characters` of text are: one per 4 characters. */
const tokensIn = (characters: number) => Math.ceil(characters / 4);

/** A message's length as the model sees it, its context line included. */
const lengthOf = (message: Message) =>
  message.role === "user"
    ? contextLine(message).length + 1 + message.text.length
    : message.text.length;

/**
 * A guess at the usage of a model call that ended before the model
 * reported it (Stopped, timed out or failed), so it still counts against
 * the Daily limit and the Conversation cap. Output is `text`, what the
 * call had said, at about 4 characters a token. Nothing is put down to
 * the cache.
 *
 * After a model call of the same reply, `finished`, its input is what that
 * call read and wrote, plus the tool results `unread` since, as JSON, at
 * about 2 characters a token. For a reply's first call, it's the last
 * reply's input count plus the text since (that reply's own included), at
 * about 4 characters a token, plus the replayed tool-call turns `unread`
 * that the last reply's count leaves out, as JSON, at about 2; with no
 * reply before, it's the system prompt and every message. Earlier lookups
 * replayed are otherwise in the last reply's count already: its last model
 * call was sent them.
 */
export function estimatedUsage(
  messages: Message[],
  text: string,
  finished?: Usage,
  unread = "",
): Usage {
  if (finished) {
    return {
      input:
        inputTokensOf(finished) +
        finished.output +
        Math.ceil(unread.length / 2),
      output: tokensIn(text.length),
      cacheWrite: 0,
      cacheRead: 0,
    };
  }
  const lastReply = messages
    .filter((message) => message.role === "assistant")
    .at(-1);
  const known = lastReply ? lastInputOf(lastReply) : 0;
  const since = lastReply
    ? messages.slice(messages.indexOf(lastReply))
    : messages;
  const characters = since.reduce(
    (total, message) => total + lengthOf(message),
    lastReply ? 0 : systemPrompt.length,
  );
  return {
    input: known + tokensIn(characters) + Math.ceil(unread.length / 2),
    output: tokensIn(text.length),
    cacheWrite: 0,
    cacheRead: 0,
  };
}
