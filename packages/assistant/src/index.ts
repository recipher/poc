/** Browser-safe shared types, routes, and limits: must not import from the server. */
import type { EndReason } from "./sse.ts";

export {
  type EndReason,
  parseReplyEvents,
  type ReplyEvent,
  encodeReplyEvent,
  keepAlive,
} from "./sse.ts";

export const assistantPaths = {
  replies: "/assistant/replies",
  conversations: "/assistant/conversations",
  stop: "/assistant/replies/stop",
  conversation: (id: string) =>
    `/assistant/conversations/${encodeURIComponent(id)}`,
  cancelProposal: "/assistant/proposals/cancel",
  confirmProposal: "/assistant/proposals/confirm",
} as const;

/** Characters. */
export const messageLimit = 8000;

/** Characters. */
export const titleLength = 48;

export const conversationDays = 90;

export interface Where {
  app: string;
  location: string;
  pageTitle: string;
}

/**
 * An App that didn't answer a reply's tool call (slow, down, or in Maintenance);
 * never one that answered with a refusal, 403, or 404.
 */
export interface UnansweredApp {
  app: string;
  maintenance?: true;
}

export const worthTryingAgain = (unanswered: readonly UnansweredApp[]) =>
  unanswered.some(({ maintenance }) => !maintenance);

export const proposalMinutes = 30;

/**
 * How many seconds a Proposal may sit at `asking`, from the User's
 * Confirm, before nobody can tell whether it was done: longer than the
 * Shell's server waits for the App.
 */
export const askingSeconds = 30;

/**
 * Panel-safe view of a Proposal: never includes its input or fingerprint.
 * Confirmable states carry the `link` where the User can check the outcome if
 * it turns `unknown`.
 */
export type Proposal =
  | (ProposalFields & { state: "to confirm"; link: string })
  | (ProposalFields & { state: "asking"; link: string })
  | (ProposalFields & { state: "done"; link: string })
  | (ProposalFields & { state: "not done"; why: "refused"; reason: string })
  | (ProposalFields & { state: "not done"; why: "cannot" | "signed out" })
  | (ProposalFields & {
      state: "not done";
      why: "unavailable";
      link: string;
      retriable?: true;
    })
  | (ProposalFields & { state: "unknown"; link: string; retriable?: true })
  | (ProposalFields & { state: "cancelled" })
  | (ProposalFields & {
      state: "out of date";
      why: "replaced" | "never confirmed";
    })
  | (ProposalFields & {
      state: "out of date";
      why: "changed";
      changedTo: string;
    });

export interface ProposalFields {
  id: string;
  app: string;
  action: string;
  summary: string;
}

export type Confirmable = Extract<
  Proposal,
  { state: "to confirm" } | { state: "unknown" } | { why: "unavailable" }
>;

export const confirmable = (proposal: Proposal): proposal is Confirmable =>
  proposal.state === "to confirm" ||
  ("retriable" in proposal && proposal.retriable === true);

export const proposalFields = ({
  id,
  app,
  action,
  summary,
}: ProposalFields): ProposalFields => ({ id, app, action, summary });

export const unknownProposal = (
  confirmed: ProposalFields & { link: string },
  retriable: boolean,
): Proposal => ({
  ...proposalFields(confirmed),
  state: "unknown",
  link: confirmed.link,
  ...(retriable && { retriable: true as const }),
});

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

export interface ProposalAnswer {
  proposal: Proposal;
}

export interface ReplyRequest extends Where {
  conversationId?: string;
  text: string;
  /** Retries the Conversation's last reply without saving `text` again. */
  retry?: true;
  /**
   * IANA time zone name (e.g. `Europe/London`); unknown values fall back to
   * UTC. Retries keep the original message's time zone.
   */
  timeZone?: string;
}

export interface Refusal {
  error: RefusalError;
}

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

export interface ConversationSummary {
  id: string;
  title: string;
  /** ISO 8601. */
  updated: string;
}

export interface ConversationList {
  conversations: ConversationSummary[];
  dailyLimit: DailyLimit;
  /** False during an Impersonation so an Impersonator can't delete the User's words. */
  deletable: boolean;
  replyingId?: string;
}

/**
 * Panel-safe message view: never exposes the Impersonator, model, usage, or
 * tool call details beyond their Apps and Proposal.
 */
export type ConversationMessage =
  | ({ id: string; role: "user"; text: string; created: string } & Where)
  | {
      id: string;
      role: "assistant";
      text: string;
      created: string;
      endReason: EndReason;
      apps?: string[];
      unanswered?: UnansweredApp[];
      cutOff?: true;
      proposal?: Proposal;
    };

export interface ConversationDetail {
  id: string;
  title: string;
  messages: ConversationMessage[];
  /** Allowed Shell paths recomputed on each load; other links render as plain labels. */
  links: string[];
  replying: boolean;
  full: boolean;
}
