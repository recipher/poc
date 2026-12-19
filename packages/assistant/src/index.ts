/**
 * What the panel and the server share: the routes' paths, the limits both
 * check, and the shapes they exchange. Browser-safe: it imports nothing
 * from the server.
 */
import type { EndReason } from "./sse.ts";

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
  conversations: "/assistant/conversations",
  stop: "/assistant/replies/stop",
  conversation: (id: string) =>
    `/assistant/conversations/${encodeURIComponent(id)}`,
  cancelProposal: "/assistant/proposals/cancel",
  confirmProposal: "/assistant/proposals/confirm",
} as const;

/** The most characters a User's message may have. */
export const messageLimit = 8000;

/** A Conversation's title is its first message, cut to this many characters. */
export const titleLength = 48;

/**
 * How many days a Conversation is kept after its last message: the store
 * treats an older one as gone, and the daily job deletes it.
 */
export const conversationDays = 90;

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

/**
 * An App that didn't answer a reply's tool call: it was slow, down or in
 * Maintenance. Never one that answered with a refusal, a 403 or a 404.
 */
export interface UnansweredApp {
  /** The App, by slug. */
  app: string;
  /** Set when it was in Maintenance, so trying again can't help yet. */
  maintenance?: true;
}

/**
 * Whether a reply some of whose Apps didn't answer may be tried again: not
 * when Maintenance was the only cause.
 */
export const worthTryingAgain = (unanswered: readonly UnansweredApp[]) =>
  unanswered.some(({ maintenance }) => !maintenance);

/**
 * How many minutes a Proposal waits to be confirmed, from when it was
 * made: the server holds it to them.
 */
export const proposalMinutes = 30;

/**
 * How many seconds a Proposal may sit at `asking`, from the User's
 * Confirm, before nobody can tell whether it was done: longer than the
 * Shell's server waits for the App.
 */
export const askingSeconds = 30;

/**
 * A Proposal as the panel shows it, on a card under the reply that made
 * it: never its input or fingerprint.
 *
 * - `to confirm` while it waits: in the Session that made it, for
 *   `proposalMinutes`, while its reply, which ended `complete`, is the
 *   Conversation's last message.
 * - `asking` from the User's Confirm until the App has answered, for
 *   `askingSeconds` at most.
 * - `done` once the App did it, with a `link` to see it at.
 * - `not done` where the App answered that it did nothing, and `why`:
 *   `refused`, with the Tool's own `reason`; `cannot`, where the Tool has
 *   gone, the User has lost the App, or it refused in words that aren't
 *   the User's to read; `unavailable`, in Maintenance or with FGA not
 *   answering the App; `signed out`.
 * - `unknown` where the App gave no answer that says what it did, in time
 *   or at all, so nobody can tell
 *   whether it was done, with a `link` to where the User can look.
 * - `cancelled` once the User cancelled it.
 * - `out of date` otherwise, and `why`: `replaced` by a later message,
 *   `never confirmed` before it stopped waiting, or `changed`, where on
 *   Confirm the App would no longer do what the card showed, with what it
 *   would do now as `changedTo`.
 */
export interface Proposal {
  id: string;
  /** The Tool's App, by slug. */
  app: string;
  /** What the Tool does, as the App's heading: "Request Leave". */
  action: string;
  /** Everything it would do, in the App's words. */
  summary: string;
  state:
    | "to confirm"
    | "asking"
    | "done"
    | "not done"
    | "unknown"
    | "cancelled"
    | "out of date";
  why?:
    | "replaced"
    | "never confirmed"
    | "changed"
    | "refused"
    | "cannot"
    | "unavailable"
    | "signed out";
  /** Why the Tool refused, in its own words. */
  reason?: string;
  /** What the App would do now, in its own words. */
  changedTo?: string;
  /** A Shell path: where it can be seen, or looked for. */
  link?: string;
  /**
   * Set while Confirm may be asked again, with the same Proposal: only
   * where trying again could help, while it would still wait.
   */
  retriable?: true;
}

/**
 * What the panel posts to `POST /assistant/proposals/cancel` and to
 * `POST /assistant/proposals/confirm`: only ids, never what would be done.
 */
export interface ProposalRequest {
  conversationId: string;
  proposalId: string;
}

/**
 * Whether a Proposal in `state` holds its reply in place: the User's
 * Confirm has asked its App, which did it, may have, or hasn't answered
 * yet. Such a reply can't be tried again, since that would take the card,
 * and what the model is told of it, out of the Conversation.
 */
export const holdsItsReply = (state: Proposal["state"]) =>
  state === "asking" || state === "done" || state === "unknown";

/** What both routes answer: the Proposal as it is now. */
export interface ProposalAnswer {
  proposal: Proposal;
}

/** What the panel posts to `POST /assistant/replies`. */
export interface ReplyRequest extends Where {
  /** The Conversation to carry on; without one, a new one is made. */
  conversationId?: string;
  text: string;
  /**
   * Tries the Conversation's last reply again, where it failed, timed out
   * or had an App that didn't answer, to the User's message `text`, which
   * isn't saved again.
   */
  retry?: true;
  /**
   * The browser's time zone, by its IANA name such as `Europe/London`,
   * which the message's date is worked out in. One the server doesn't know
   * is taken as UTC. Try again keeps the original message's.
   */
  timeZone?: string;
}

/** A refusal's body: a machine-readable `error`, for the panel's notice. */
export interface Refusal {
  error: RefusalError;
}

/**
 * Why `POST /assistant/replies` refused, before calling the model:
 * `daily-limit` once the User's Daily limit is spent, `conversation-full`
 * once the Conversation's last reply reached the Conversation cap,
 * `replying` while the User has a reply in flight already, maybe in another
 * tab.
 */
export type RefusalError =
  | "invalid"
  | "message-too-long"
  | "not-found"
  | "daily-limit"
  | "conversation-full"
  | "replying";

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

/** A Conversation as `GET /assistant/conversations` lists it. */
export interface ConversationSummary {
  id: string;
  title: string;
  /** When it was last used, ISO 8601. */
  updated: string;
}

/**
 * `GET /assistant/conversations`'s body: the Session's User's
 * Conversations, newest first, and how much of their Daily limit is used.
 */
export interface ConversationList {
  conversations: ConversationSummary[];
  dailyLimit: DailyLimit;
  /**
   * Whether the Session may delete them: not during an Impersonation, so
   * an Impersonator can't delete the User's words.
   */
  deletable: boolean;
  /** The Conversation the User has a reply in flight for, if any. */
  replyingId?: string;
}

/**
 * A message as `GET /assistant/conversations/:id` returns it: what the
 * panel shows, and never the Impersonator, the model, the usage or
 * anything of a reply's tool calls but their Apps and its Proposal.
 */
export type ConversationMessage =
  | ({ id: string; role: "user"; text: string; created: string } & Where)
  | {
      id: string;
      role: "assistant";
      text: string;
      created: string;
      endReason: EndReason;
      /** The Apps that answered its tool calls, by slug, if any did. */
      apps?: string[];
      /** The Apps that didn't answer, if any. */
      unanswered?: UnansweredApp[];
      /** Set when it ran out of length, so isn't finished. */
      cutOff?: true;
      /** The Proposal it made, if it made one, as it stands now. */
      proposal?: Proposal;
    };

/**
 * `GET /assistant/conversations/:id`'s body: one Conversation and its
 * messages, oldest first, without any reply Try again has since taken the
 * place of. An object, so it can carry more about the
 * Conversation beside them. A missing Conversation, or another User's, is
 * a 404 with the `not-found` refusal.
 */
export interface ConversationDetail {
  id: string;
  title: string;
  messages: ConversationMessage[];
  /**
   * The addresses its replies may show as links, each a Shell path, worked
   * out afresh at each load: any other link in a reply shows as its label.
   */
  links: string[];
  /** Whether the User has a reply in flight for this Conversation. */
  replying: boolean;
  /**
   * Whether it's reached the Conversation cap, so a send to it would be
   * refused as `conversation-full`.
   */
  full: boolean;
}
