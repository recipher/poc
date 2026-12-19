import { inputTokensOf, type Limits } from "./limits.ts";
import type { ModelToolCall } from "./model.ts";
import type { Usage } from "./store.ts";
import { toolCallCap } from "./tool-calls.ts";
import { costOfAll } from "./usage.ts";

/**
 * How a reply ends when it can't look up all it wants: the model asked for
 * a Tool again after being told it was past the reply's cap on tool calls,
 * or a model call that asked for one reached the Conversation cap.
 */
export const couldNotFinishReply =
  "I couldn’t finish looking that up. Try asking for less at once.";

/** How a reply ends when the day's spend reaches the Daily limit inside it. */
export const dailyLimitReply =
  "You’ve reached today’s limit, so I couldn’t finish this. It resets at midnight UTC.";

/**
 * What bounds one reply, whatever is asked: the Daily limit, the
 * Conversation cap and the cap on tool calls, `toolCallCap`.
 */
export interface ReplyBounds {
  /**
   * Where a model call asked for Tools, given the usage of the reply's
   * model calls so far: the sentence the reply ends with in place of
   * another call, or nothing if it may have one. At the Daily limit that's
   * `dailyLimitReply`; once the last call reached the Conversation cap, or
   * the model asks again after being told it's past the cap on tool calls,
   * `couldNotFinishReply`.
   */
  endsBefore(usages: Usage[]): string | undefined;
  /**
   * A turn's tool calls, as those that run and those refused as past the
   * cap. Each counts toward it, whatever becomes of it.
   */
  take(asked: ModelToolCall[]): {
    running: ModelToolCall[];
    refused: ModelToolCall[];
  };
}

/**
 * The bounds of a reply by the model `modelId`, for a User who has spent
 * `spent` today before it.
 */
export function replyBounds({
  modelId,
  spent,
  limits: { dailyLimit, conversationCap },
}: {
  modelId: string;
  /** The User's spend today before this reply, in US dollars. */
  spent: number;
  limits: Limits;
}): ReplyBounds {
  /** How many tool calls the reply has made, of `toolCallCap`. */
  let callsMade = 0;
  /** Whether the model has been told it's past the cap on tool calls. */
  let toldPastCap = false;
  return {
    endsBefore(usages) {
      if (spent + costOfAll(modelId, usages) >= dailyLimit) {
        return dailyLimitReply;
      }
      const last = usages.at(-1);
      if (
        toldPastCap ||
        (last !== undefined && inputTokensOf(last) >= conversationCap)
      ) {
        return couldNotFinishReply;
      }
      return undefined;
    },
    take(asked) {
      const running = asked.slice(0, toolCallCap - callsMade);
      const refused = asked.slice(running.length);
      callsMade += running.length;
      toldPastCap = refused.length > 0;
      return { running, refused };
    },
  };
}
