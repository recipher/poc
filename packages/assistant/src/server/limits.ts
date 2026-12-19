import type { DailyLimit } from "../index.ts";
import { assistantDefaults } from "../infra.ts";
import type {
  AssistantMessage,
  ConversationStore,
  Message,
  Usage,
} from "./store.ts";

/**
 * The Assistant's limits, the same for every User and set per stage:
 * `dailyLimit` in US dollars of model spend per UTC day, and
 * `conversationCap`, the most input tokens a Conversation's last reply may
 * have used for it to carry on.
 */
export interface Limits {
  dailyLimit: number;
  conversationCap: number;
}

/**
 * The limits off production (`assistantDefaults`): what the Shell falls back
 * to where its environment sets none.
 */
export const defaultLimits: Limits = {
  dailyLimit: assistantDefaults.dailyLimitUsd,
  conversationCap: assistantDefaults.conversationCapTokens,
};

/** A model's rates, in US dollars per million tokens. */
export interface Price {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  /**
   * The long-context rate: a single model call whose input passes `over`
   * tokens is charged `times` every rate above, for the whole call.
   */
  longContext?: { over: number; times: number };
}

/**
 * The per-model price table, by model family. A model is priced by the
 * first family its id names (`fake` is priced as Haiku, so local use
 * counts); an id naming none is priced at the dearest rates, so an unknown
 * model never spends more than the Daily limit allows.
 *
 * Bedrock's on-demand rates for Claude 5.5, with the 5-minute cache write.
 * Haiku's long-context rate is Anthropic's own, and Bedrock charges it: a
 * call of 170,655 input tokens was billed at five times the cache-write,
 * input and output rates, on usage types of their own (`…_long_ctx_…`), in
 * Cost Explorer (https://github.com/recipher/poc/issues/916). A cache read
 * at that rate hasn't been seen.
 */
const haiku: Price = {
  input: 0.11,
  output: 0.55,
  cacheWrite: 0.1375,
  cacheRead: 0.011,
  longContext: { over: 100_000, times: 5 },
};

export const prices = {
  sonnet: { input: 2.2, output: 11, cacheWrite: 2.75, cacheRead: 0.11 },
  haiku,
  fake: haiku,
} as const satisfies Record<string, Price>;

export function priceOf(modelId: string): Price {
  const id = modelId.toLowerCase();
  const family = (Object.keys(prices) as (keyof typeof prices)[]).find((name) =>
    id.includes(name),
  );
  return family ? prices[family] : prices.sonnet;
}

/**
 * What one model call's `usage` cost on `modelId`, in US dollars. A reply
 * of several model calls costs the sum of each, never this of their sum:
 * the long-context rate is by the single call.
 */
export function costOf(modelId: string, usage: Usage): number {
  const price = priceOf(modelId);
  const { longContext } = price;
  const times =
    longContext && inputTokensOf(usage) > longContext.over
      ? longContext.times
      : 1;
  return (
    (times *
      (usage.input * price.input +
        usage.output * price.output +
        usage.cacheWrite * price.cacheWrite +
        usage.cacheRead * price.cacheRead)) /
    1_000_000
  );
}

/**
 * Every input token a reply's request held, cached or not: what the
 * Conversation cap counts. With prompt caching, Bedrock's `input` is only
 * the uncached part.
 */
export const inputTokensOf = (usage: Usage) =>
  usage.input + usage.cacheWrite + usage.cacheRead;

/**
 * The input tokens of a reply's last model call, cached or not: what the
 * Conversation has grown to. A reply kept before replies made several
 * model calls has only its one call's usage.
 */
export const lastInputOf = (reply: AssistantMessage) =>
  reply.lastCallInput ?? inputTokensOf(reply.usage);

/**
 * Whether a Conversation, its `messages` oldest first, has reached
 * `conversationCap`: its last reply's last model call used that many input
 * tokens or more.
 */
export function isFull(messages: Message[], conversationCap: number): boolean {
  const lastReply = messages
    .filter((message) => message.role === "assistant")
    .at(-1);
  return lastReply !== undefined && lastInputOf(lastReply) >= conversationCap;
}

/** The UTC day `at` falls on, `YYYY-MM-DD`: the Daily limit's period. */
export const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/** When the Daily limit next resets after `at`: the next midnight UTC. */
export function resetOf(at: Date): Date {
  const reset = new Date(at);
  reset.setUTCHours(24, 0, 0, 0);
  return reset;
}

/** `spent` dollars of `limit`, as the panel shows it. */
export function dailyLimitSummary(
  spent: number,
  limit: number,
  now: Date,
): DailyLimit {
  const percentUsed = spent >= limit ? 100 : Math.floor((spent / limit) * 100);
  return { percentUsed, resetsAt: resetOf(now).toISOString() };
}

/**
 * `userSub`'s Daily limit today, from the store: what
 * `GET /assistant/conversations` carries as its `dailyLimit`.
 */
export async function dailyLimitOf({
  store,
  userSub,
  now,
  limit,
}: {
  store: ConversationStore;
  userSub: string;
  now: Date;
  limit: number;
}): Promise<DailyLimit> {
  const spent = await store.dailySpend(userSub, dayOf(now));
  return dailyLimitSummary(spent, limit, now);
}
