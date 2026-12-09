import type { DailyLimit } from "../index.ts";
import { assistantDefaults } from "../infra.ts";
import type { ConversationStore, Message, Usage } from "./store.ts";

/**
 * The Assistant's limits, the same for every User and set per stage
 * (#406): `dailyLimit` in US dollars of model spend per UTC day, and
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
}

/**
 * The per-model price table, by model family. A model is priced by the
 * first family its id names (`fake` is priced as Haiku, so local use
 * counts); an id naming none is priced at the dearest rates, so an unknown
 * model never spends more than the Daily limit allows.
 *
 * Bedrock's on-demand rates for Claude 5.5, with the 5-minute cache write.
 */
export const prices = {
  sonnet: { input: 2.2, output: 11, cacheWrite: 2.75, cacheRead: 0.11 },
  haiku: { input: 0.11, output: 0.55, cacheWrite: 0.1375, cacheRead: 0.011 },
  fake: { input: 0.11, output: 0.55, cacheWrite: 0.1375, cacheRead: 0.011 },
} as const satisfies Record<string, Price>;

/** The rates `modelId` is charged at. */
export function priceOf(modelId: string): Price {
  const id = modelId.toLowerCase();
  const family = (Object.keys(prices) as (keyof typeof prices)[]).find((name) =>
    id.includes(name),
  );
  return family ? prices[family] : prices.sonnet;
}

/** What `usage` cost on `modelId`, in US dollars. */
export function costOf(modelId: string, usage: Usage): number {
  const price = priceOf(modelId);
  return (
    (usage.input * price.input +
      usage.output * price.output +
      usage.cacheWrite * price.cacheWrite +
      usage.cacheRead * price.cacheRead) /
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
 * Whether a Conversation, its `messages` oldest first, has reached
 * `conversationCap`: its last reply used that many input tokens or more.
 */
export function isFull(messages: Message[], conversationCap: number): boolean {
  const lastReply = messages
    .filter((message) => message.role === "assistant")
    .at(-1);
  return (
    lastReply !== undefined && inputTokensOf(lastReply.usage) >= conversationCap
  );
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
