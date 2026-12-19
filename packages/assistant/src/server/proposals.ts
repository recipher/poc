import { fromOrigin } from "@poc/auth/origin";
import {
  credentialFor,
  getImpersonation,
  getSid,
  getUser,
} from "@poc/auth/react-router.server";
import {
  loggedOutOfDate,
  logToolCall as logToolCallLine,
  resultBytes,
  resultLimitBytes,
  type ToolCallLog,
  type ToolCallLogLevel,
} from "@poc/tools";
import type { AppTools, ToolOutcome } from "@poc/tools/client";
import type { RouterContextProvider } from "react-router";
import { z } from "zod";

import {
  askingSeconds,
  confirmable,
  type Proposal,
  type ProposalAnswer,
  proposalFields,
  proposalMinutes,
  type ProposalRequest,
  unknownProposal,
} from "../index.ts";
import { type ActionArgs, refusal } from "./action.ts";
import { withoutReplaced } from "./replaced.ts";
import type {
  ConversationStore,
  Message,
  ProposalOutcome,
  StoredProposal,
} from "./store.ts";
import { askApp, loggedOutcome, toolCallWaitMs } from "./tool-calls.ts";

/** How long a Proposal waits to be confirmed, in ms. */
const proposalWaitsMs = proposalMinutes * 60 * 1000;

/** How long a Proposal may sit at `asking` before it's given up on, in ms. */
const askingMs = askingSeconds * 1000;

/**
 * What the model is told once an App has proposed: only that the Proposal
 * waits for the User. Never the summary, which is the card's to show.
 */
export const proposedSentence =
  "A card now asks the User to confirm this. Nothing has been done, and nothing will be unless they confirm.";

/**
 * What the model is told of a second call to a Tool that acts in one
 * reply, which no App is asked: one Proposal waits at a time.
 */
export const oneAtATime =
  "Not proposed: one at a time. A reply can propose only one action.";

/**
 * What has become of a Proposal since an earlier reply made it, in the
 * Shell's own words and nothing of its App's: never that anything was done
 * unless the User confirmed it and the App did it. It's all a User turn
 * may say of one ({@link laterToldOf} has the App's words too).
 */
export function becameOf(proposal: StoredProposal | undefined): string {
  const { state, outcome } = proposal ?? {};
  if (state === "cancelled") {
    return "The User cancelled this. Nothing was done.";
  }
  if (state === "asking" || outcome?.state === "unknown") {
    return "The User confirmed this, but the App gave no clear answer, so nobody knows whether it was done. Don't say it was or it wasn't: look it up, or tell the User to check.";
  }
  if (outcome?.state === "done") {
    return "The User confirmed this after you replied, and it was done.";
  }
  if (outcome?.state === "not done") {
    return outcome.why === "refused"
      ? "The User confirmed this, but the App refused, and nothing was done."
      : "The User confirmed this, but the App couldn't do it then. Nothing was done.";
  }
  if (outcome?.state === "out of date") {
    return "The User confirmed this, but what it would do had changed by then, so nothing was done. Propose it again if they still want it.";
  }
  return "The User didn't confirm this, and it's out of date. Nothing was done.";
}

/**
 * What the model is told, in a later reply, of a Proposal an earlier one
 * made, as its tool-result block: what has become of it since
 * ({@link becameOf}), with the App's reason where it refused and the
 * Tool's `result` where it was done.
 */
export function laterToldOf(
  proposal: StoredProposal | undefined,
): Record<string, unknown> {
  const proposed = becameOf(proposal);
  const { state, outcome } = proposal ?? {};
  // One cancelled, or that nobody can tell of, has no App's word to add.
  if (state === "cancelled" || state === "asking") return { proposed };
  if (outcome?.state === "done") return { proposed, result: outcome.result };
  if (outcome?.state === "not done" && outcome.why === "refused") {
    return { proposed: `${proposed.slice(0, -1)}: ${outcome.reason}` };
  }
  return { proposed };
}

/** Whose request it is: what a Proposal is held to. */
export interface ProposalSession {
  /** The Session's `sid`, if it has one. */
  sid?: string;
  /** The Impersonator's `sub`, during an Impersonation. */
  impersonatorSub?: string;
}

/** The request's Session, as a Proposal is held to it. */
export function proposalSession(
  context: Readonly<RouterContextProvider>,
): ProposalSession {
  return {
    sid: getSid(context) ?? undefined,
    impersonatorSub: getImpersonation(context).impersonator?.id,
  };
}

/** Who a Proposal is shown to, and when: what says whether it still waits. */
export interface Viewer {
  now: Date;
  session: ProposalSession;
  /** Its Conversation's messages. */
  messages: Message[];
}

/** The request's {@link Viewer} at `now`, of a Conversation's `messages`. */
export function viewerOf(
  context: Readonly<RouterContextProvider>,
  now: Date,
  messages: Message[],
): Viewer {
  return { now, session: proposalSession(context), messages };
}

/**
 * Whether `proposal` is still the Conversation's to confirm, or to try
 * again, for `session` at `now`:
 *
 * - `replaced`, unless its reply is the Conversation's last message, with
 *   no reply having replaced it;
 * - else `lapsed`, unless that reply ended `complete`, it was made within
 *   `proposalMinutes`, in this Session, so not after sign-out, and under
 *   the same Impersonator, or none, so not once an Impersonation has ended.
 */
function stillWaiting(
  proposal: StoredProposal,
  { now, session, messages }: Viewer,
): "waits" | "replaced" | "lapsed" {
  const last = withoutReplaced(messages).at(-1);
  if (last?.id !== proposal.replyId) return "replaced";
  return last.role === "assistant" &&
    last.endReason === "complete" &&
    now.getTime() - new Date(proposal.created).getTime() < proposalWaitsMs &&
    proposal.sid !== undefined &&
    proposal.sid === session.sid &&
    proposal.impersonatorSub === session.impersonatorSub
    ? "waits"
    : "lapsed";
}

/**
 * The Shell path a confirmed Proposal can be seen at, or looked for: the
 * `link` at the top of `from`, where it's in the Tool's own App, or that
 * App's root. `from` is the Tool's result once it's done, and until
 * anybody knows, the Proposal with the link its App proposed.
 */
function linkIn(app: string, from: unknown): string {
  const root = `/${app}`;
  const { link } = (from ?? {}) as { link?: unknown };
  return typeof link === "string" &&
    (link === root ||
      ["/", "?", "#"].some((next) => link.startsWith(root + next)))
    ? link
    : root;
}

/**
 * A Proposal just made, as its card first shows it: `to confirm`, with
 * where it would be looked for should nobody be able to tell whether its
 * Confirm did it.
 */
export const proposed = (proposal: StoredProposal): Proposal => ({
  ...proposalFields(proposal),
  state: "to confirm",
  link: linkIn(proposal.app, proposal),
});

/**
 * `proposal` as the panel shows it to `session` at `now`, given its
 * Conversation's `messages`: the one place that decides whether it can be
 * confirmed, or tried again.
 *
 * One kept as `to confirm` still waits only while {@link stillWaiting} says
 * so: otherwise it's out of date, `replaced` or `never confirmed`. One
 * kept as `asking` for over `askingSeconds` is `unknown`: the server that
 * asked has died, or its answer was lost. And one whose Confirm might yet
 * work, the App having been `unavailable` or the answer `unknown`, is
 * `retriable` for as long as it would have waited.
 */
export function shownProposal(
  proposal: StoredProposal,
  viewer: Viewer,
): Proposal {
  const fields = proposalFields(proposal);
  const waits = () => stillWaiting(proposal, viewer);
  const lookedFor = linkIn(proposal.app, proposal);
  const unknown = () =>
    unknownProposal({ ...fields, link: lookedFor }, waits() === "waits");
  switch (proposal.state) {
    case "cancelled":
      return { ...fields, state: "cancelled" };
    case "to confirm":
    case "out of date": {
      if (proposal.outcome) {
        const { changedTo } = proposal.outcome;
        return { ...fields, state: "out of date", why: "changed", changedTo };
      }
      const waiting = proposal.state === "to confirm" && waits();
      if (waiting === "waits") {
        return { ...fields, state: "to confirm", link: lookedFor };
      }
      return {
        ...fields,
        state: "out of date",
        why: waiting === "lapsed" ? "never confirmed" : "replaced",
      };
    }
    case "asking": {
      const since = new Date(proposal.asked ?? proposal.created).getTime();
      return viewer.now.getTime() - since <= askingMs
        ? { ...fields, state: "asking", link: lookedFor }
        : unknown();
    }
    case "unknown":
      return unknown();
    case "done":
      return {
        ...fields,
        state: "done",
        link: linkIn(proposal.app, proposal.outcome.result),
      };
    case "not done": {
      const { outcome } = proposal;
      switch (outcome.why) {
        case "refused":
          return {
            ...fields,
            state: "not done",
            why: "refused",
            reason: outcome.reason,
          };
        case "unavailable":
          return {
            ...fields,
            state: "not done",
            why: "unavailable",
            link: lookedFor,
            ...(waits() === "waits" && { retriable: true as const }),
          };
        default:
          return { ...fields, state: "not done", why: outcome.why };
      }
    }
  }
}

/**
 * Puts every Proposal still waiting in the Conversation out of date: at
 * the User's next message there, or when Try again replaces a reply.
 */
export async function putProposalsOutOfDate(
  store: ConversationStore,
  conversationId: string,
): Promise<void> {
  const waiting = (await store.proposals(conversationId)).filter(
    ({ state }) => state === "to confirm",
  );
  await Promise.all(
    waiting.map(({ id }) =>
      store.endProposal(conversationId, id, "out of date"),
    ),
  );
}

export interface ProposalsOptions {
  store: ConversationStore;
  /** The server's clock. */
  now?: () => Date;
  /** The Shell's public URL, its `SHELL_URL`: the only origin served. */
  shellUrl?: string;
}

export interface ConfirmProposalOptions extends ProposalsOptions {
  /** How the Apps are reached. */
  client: AppTools;
  /**
   * How long Confirm waits for the App, in ms: under `askingSeconds`, so
   * its own answer comes before the Proposal is given up on.
   */
  waitMs?: number;
  /**
   * Told of each call to an App: what `ToolCallLog` holds, never its input
   * or result, and at which level.
   */
  logToolCall?: (entry: ToolCallLog, level: ToolCallLogLevel) => void;
}

const proposalRequest = z.object({
  conversationId: z.string().min(1).max(64),
  proposalId: z.string().min(1).max(64),
}) satisfies z.ZodType<ProposalRequest>;

/**
 * The Session's User's Proposal a request names, and its Conversation's
 * id: or the refusal, 403 from another origin, 400 `invalid` for a body
 * that isn't a `ProposalRequest`, and 404 `not-found` for another User's
 * Conversation, a missing one, or no such Proposal in it.
 */
async function proposalOf(
  { request, context }: ActionArgs,
  { store, shellUrl }: Pick<ProposalsOptions, "store" | "shellUrl">,
): Promise<Response | { conversationId: string; proposal: StoredProposal }> {
  if (!fromOrigin(request, shellUrl)) {
    return new Response(null, { status: 403 });
  }
  const parsed = proposalRequest.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success) return refusal("invalid", 400);
  const { conversationId, proposalId } = parsed.data;
  const conversation = await store.findConversation(
    getUser(context).id,
    conversationId,
  );
  const proposal =
    conversation && (await storedProposal(store, conversation.id, proposalId));
  if (!conversation || !proposal) return refusal("not-found", 404);
  return { conversationId: conversation.id, proposal };
}

/** The Conversation's Proposal `id` as it's kept now, if it is. */
const storedProposal = async (
  store: ConversationStore,
  conversationId: string,
  id: string,
) => (await store.proposals(conversationId)).find((each) => each.id === id);

/**
 * A Proposal's route's answer: the Conversation's Proposal `id` as it's
 * kept now, or else as `read` earlier, shown as it is for the request.
 */
async function answerAsKept(
  read: StoredProposal,
  conversationId: string,
  { context }: ActionArgs,
  { store, now }: { store: ConversationStore; now: () => Date },
): Promise<Response> {
  const [kept, messages] = await Promise.all([
    storedProposal(store, conversationId, read.id),
    store.messages(conversationId),
  ]);
  return Response.json({
    proposal: shownProposal(kept ?? read, viewerOf(context, now(), messages)),
  } satisfies ProposalAnswer);
}

/**
 * `POST /assistant/proposals/cancel`'s action: cancels a Proposal of the
 * Session's User's Conversation, for good, and answers it as it is now
 * (`ProposalAnswer`). Only one {@link shownProposal} gives as `to confirm`
 * is cancelled, as only that one can be confirmed: so in the Session it
 * was made in, and by nobody impersonating its User. Any other is left as
 * it is. The App is asked nothing: nothing was ever done.
 *
 * It's refused as {@link proposalOf} says.
 */
export function cancelProposalAction({
  store,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
}: ProposalsOptions) {
  return async (args: ActionArgs): Promise<Response> => {
    const found = await proposalOf(args, { store, shellUrl });
    if (found instanceof Response) return found;
    const { conversationId, proposal } = found;

    const shown = shownProposal(
      proposal,
      viewerOf(args.context, now(), await store.messages(conversationId)),
    );
    if (shown.state === "to confirm") {
      // Lost to a Confirm or a message that came first: answered as it is.
      await store.endProposal(conversationId, proposal.id, "cancelled");
    }
    return answerAsKept(proposal, conversationId, args, { store, now });
  };
}

/**
 * What a confirmed Proposal came to, from what its App answered `do`:
 *
 * - a result: `done`. One over the result limit isn't kept.
 * - the Tool's own refusal (`refused`): `not done`, with its reason. Any
 *   other refusal is worded for the model or for the Shell, not the User:
 *   `cannot`.
 * - a proposal: what the App would do now isn't what the card showed, so
 *   it did nothing: `out of date`.
 * - a 404 or a 403: `cannot`. A 401: `signed out`.
 * - Maintenance, or the App's own word that it ran nothing (FGA didn't
 *   answer it before `do` began): `unavailable`.
 * - anything else, when the App may have done it all the same: `unknown`.
 *   That includes a 503 that isn't in the App's own words, which whatever
 *   sits in front of the App can answer after the App has done it.
 */
function outcomeOf(answered: ToolOutcome): ProposalOutcome {
  switch (answered.kind) {
    case "result":
      return {
        state: "done",
        result:
          resultBytes(answered.result) > resultLimitBytes
            ? null
            : answered.result,
      };
    case "refusal":
      return answered.refusal.reason === "refused"
        ? {
            state: "not done",
            why: "refused",
            reason: answered.refusal.message,
          }
        : { state: "not done", why: "cannot" };
    case "proposal":
      return { state: "out of date", changedTo: answered.proposal.summary };
    case "no_such_tool":
    case "not_permitted":
      return { state: "not done", why: "cannot" };
    case "credential":
      return { state: "not done", why: "signed out" };
    case "maintenance":
      return { state: "not done", why: "unavailable" };
    case "unavailable":
      return answered.ranNothing
        ? { state: "not done", why: "unavailable" }
        : { state: "unknown" };
  }
}

/**
 * What a Try again came to, of a Proposal read as `before` it: `outcome`,
 * unless nobody could tell what the earlier Confirm did and this one was
 * turned away before the App looked its key up (Maintenance, FGA's
 * silence, a 403, a 404 or a 401). That says only that nothing was done
 * this time, so it's still `unknown`. The App's own refusal, or its
 * changed proposal, comes after it found the key unused, and stands.
 */
function afterUnknown(
  before: StoredProposal,
  outcome: ProposalOutcome,
): ProposalOutcome {
  const couldNotTell =
    before.state === "asking" || before.outcome?.state === "unknown";
  return couldNotTell &&
    outcome.state === "not done" &&
    outcome.why !== "refused"
    ? { state: "unknown" }
    : outcome;
}

/**
 * `POST /assistant/proposals/confirm`'s action: the only path by which the
 * Shell asks an App to do anything (ADR 0094). It does a Proposal of the
 * Session's User's Conversation, once, and answers it as it is then
 * (`ProposalAnswer`). The request names the Proposal and nothing else:
 * what runs is the input kept when it was made.
 *
 * Only a Proposal {@link shownProposal} gives as `to confirm`, or as
 * `retriable`, is asked for; any other is answered as it is, with no App
 * asked. It's moved to `asking` by a conditional write, so of a double
 * click or two tabs only one goes on, to ask the Proposal's App to `do`
 * its Tool as the User: with the kept input, the Proposal's id as the key,
 * which Try again therefore sends again, and the fingerprint of what the
 * card showed. What the App answers is kept as the Proposal's outcome
 * ({@link outcomeOf}, {@link afterUnknown}).
 *
 * No model is called, so it's free of the Daily limit and allowed past it,
 * and no reply follows: a later reply is told the outcome
 * ({@link laterToldOf}).
 *
 * It's refused as {@link proposalOf} says.
 */
export function confirmProposalAction({
  store,
  client,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
  waitMs = toolCallWaitMs,
  logToolCall = logToolCallLine,
}: ConfirmProposalOptions) {
  return async (args: ActionArgs): Promise<Response> => {
    const found = await proposalOf(args, { store, shellUrl });
    if (found instanceof Response) return found;
    const { conversationId, proposal } = found;
    const { id, app, tool } = proposal;
    const asItIsNow = () =>
      answerAsKept(proposal, conversationId, args, { store, now });

    const shown = shownProposal(
      proposal,
      viewerOf(args.context, now(), await store.messages(conversationId)),
    );
    if (!confirmable(shown)) return asItIsNow();
    const askedAt = now().toISOString();
    if (!(await store.askProposal(conversationId, proposal, askedAt))) {
      return asItIsNow();
    }

    const answered = await askApp(
      {
        client,
        credentialFor: (to) => credentialFor(args.context, to),
        waitMs,
        log: logToolCall,
      },
      app,
      {
        name: tool,
        input: proposal.input,
        step: "do",
        key: id,
        fingerprint: proposal.fingerprint,
        asked: { conversation: conversationId, reply: proposal.replyId },
      },
      {
        sub: getUser(args.context).id,
        conversation: conversationId,
        reply: proposal.replyId,
      },
      {
        logged: (outcome) => ({
          outcome:
            outcome.kind === "proposal"
              ? loggedOutOfDate
              : loggedOutcome(outcome),
        }),
      },
    );
    // Lost only to a later Confirm, once this one was given up on.
    await store.settleProposal(
      conversationId,
      id,
      askedAt,
      afterUnknown(proposal, outcomeOf(answered)),
    );
    return asItIsNow();
  };
}
