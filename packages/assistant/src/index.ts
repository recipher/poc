/**
 * What the panel and the server share: the routes' paths, the limits both
 * check, and the shapes they exchange. Browser-safe: it imports nothing
 * from the server.
 */
export {
  type EndReason,
  parseReplyEvents,
  type ReplyEvent,
  encodeReplyEvent,
  keepAlive,
} from "./sse.ts";

/** The Assistant's routes, under the Shell's static `assistant` prefix. */
export const assistantPaths = {
  replies: "/assistant/replies",
  dailyLimit: "/assistant/daily-limit",
} as const;

/** The most characters a User's message may have. */
export const messageLimit = 8000;

/** A Conversation's title is its first message, cut to this many characters. */
export const titleLength = 48;

/**
 * Where the User sent a message from: the App's slug, its Location (the
 * path, search and hash inside the App, such as `/jobs/42`) and the page's
 * title.
 */
export interface Where {
  app: string;
  location: string;
  pageTitle: string;
}

/** What the panel posts to `POST /assistant/replies`. */
export interface ReplyRequest extends Where {
  /** The Conversation to carry on; without one, a new one is made. */
  conversationId?: string;
  text: string;
}

/** A refusal's body: a machine-readable `error`, for the panel's notice. */
export interface Refusal {
  error: RefusalError;
}

/**
 * Why `POST /assistant/replies` refused, before calling the model:
 * `daily-limit` once the User's Daily limit is spent, `conversation-full`
 * once the Conversation's last reply reached the Conversation cap.
 */
export type RefusalError =
  | "invalid"
  | "message-too-long"
  | "not-found"
  | "daily-limit"
  | "conversation-full";

/**
 * How much of the User's Daily limit is used, as a percentage and never
 * money, and when it resets (midnight UTC, ISO 8601). `percentUsed` is
 * rounded down, so it's 100 only once the limit is spent; it never goes
 * over 100, though spend may, by the reply that crossed it.
 */
export interface DailyLimit {
  percentUsed: number;
  resetsAt: string;
}
