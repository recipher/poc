import { fromOrigin } from "@poc/auth/origin";
import {
  credentialFor,
  getImpersonation,
  getSid,
  getUser,
} from "@poc/auth/react-router.server";
import {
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
  type Proposal,
  type ProposalAnswer,
  proposalMinutes,
  type ProposalRequest,
  type Refusal,
} from "../index.ts";
import { withoutReplaced } from "./replaced.ts";
import type {
  ConversationStore,
  Message,
  ProposalOutcome,
  StoredProposal,
} from "./store.ts";
import {
  levelOf,
  loggedOutcome,
  toolCallWaitMs,
  within,
} from "./tool-calls.ts";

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
 * What the model is told, in a later reply, of a Proposal an earlier one
 * made, as its tool-result block: what has become of it since, and never
 * that anything was done unless the User confirmed it and the App did it.
 * Of one that was done, the Tool's `result` too.
 */
export function laterToldOf(
  proposal: StoredProposal | undefined,
): Record<string, unknown> {
  const { state, outcome } = proposal ?? {};
  if (state === "cancelled") {
    return { proposed: "The User cancelled this. Nothing was done." };
  }
  if (state === "asking" || outcome?.state === "unknown") {
    return {
      proposed:
        "The User confirmed this, but the App gave no answer in time, so nobody knows whether it was done. Don't say it was or it wasn't: look it up, or tell the User to check.",
    };
  }
  if (outcome?.state === "done") {
    return {
      proposed: "The User confirmed this, and it was done.",
      result: outcome.result,
    };
  }
  if (outcome?.state === "not done") {
    return {
      proposed:
        outcome.why === "refused"
          ? `The User confirmed this, but the App refused, and nothing was done: ${outcome.reason}`
          : "The User confirmed this, but the App couldn't do it then. Nothing was done.",
    };
  }
  if (outcome?.state === "out of date") {
    return {
      proposed:
        "The User confirmed this, but what it would do had changed by then, so nothing was done. Propose it again if they still want it.",
    };
  }
  return {
    proposed:
      "The User didn't confirm this, and it's out of date. Nothing was done.",
  };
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

/** What says whether a Proposal still waits: when, for whom, and after what. */
interface Asking {
  now: Date;
  session: ProposalSession;
  /** Its Conversation's messages. */
  messages: Message[];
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
function standing(
  proposal: StoredProposal,
  { now, session, messages }: Asking,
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
 * The Shell path a done Proposal can be seen at: the `link` at the top of
 * the Tool's result, where it's in the Tool's own App, or that App's root.
 */
function linkOf(app: string, result: unknown): string {
  const root = `/${app}`;
  const { link } = (result ?? {}) as { link?: unknown };
  return typeof link === "string" &&
    (link === root ||
      ["/", "?", "#"].some((next) => link.startsWith(root + next)))
    ? link
    : root;
}

/**
 * `proposal` as the panel shows it to `session` at `now`, given its
 * Conversation's `messages`: the one place that decides whether it can be
 * confirmed, or tried again.
 *
 * One kept as `to confirm` still waits only while {@link standing} says
 * so: otherwise it's out of date, `replaced` or `never confirmed`. One
 * kept as `asking` for over `askingSeconds` is `unknown`: the server that
 * asked has died, or its answer was lost. And one whose Confirm might yet
 * work, the App having been `unavailable` or the answer `unknown`, is
 * `retriable` for as long as it would have waited.
 */
export function shownProposal(
  proposal: StoredProposal,
  asking: Asking,
): Proposal {
  const { id, app, action, summary, state, outcome } = proposal;
  const shown = { id, app, action, summary };
  const retriable = standing(proposal, asking) === "waits" && {
    retriable: true as const,
  };
  switch (state) {
    case "cancelled":
      return { ...shown, state };
    case "to confirm":
    case "out of date": {
      if (outcome?.state === "out of date") {
        const { changedTo } = outcome;
        return { ...shown, state: "out of date", why: "changed", changedTo };
      }
      const stands = state === "to confirm" && standing(proposal, asking);
      if (stands === "waits") return { ...shown, state: "to confirm" };
      return {
        ...shown,
        state: "out of date",
        why: stands === "lapsed" ? "never confirmed" : "replaced",
      };
    }
    case "asking": {
      const since = new Date(proposal.asked ?? proposal.created).getTime();
      if (asking.now.getTime() - since <= askingMs) return { ...shown, state };
      return { ...shown, state: "unknown", link: `/${app}`, ...retriable };
    }
    case "unknown":
      return { ...shown, state, link: `/${app}`, ...retriable };
    case "done":
      return {
        ...shown,
        state,
        link: linkOf(app, outcome?.state === "done" && outcome.result),
      };
    case "not done": {
      const failed = outcome?.state === "not done" ? outcome : undefined;
      const why = failed?.why ?? "cannot";
      return {
        ...shown,
        state,
        why,
        ...(failed?.why === "refused" && { reason: failed.reason }),
        ...(why === "unavailable" && retriable),
      };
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

type ActionArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
};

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
async function requested(
  { request, context }: ActionArgs,
  { store, shellUrl }: Pick<ProposalsOptions, "store" | "shellUrl">,
): Promise<Response | { conversationId: string; proposal: StoredProposal }> {
  if (!fromOrigin(request, shellUrl)) {
    return new Response(null, { status: 403 });
  }
  const parsed = proposalRequest.safeParse(
    await request.json().catch(() => undefined),
  );
  if (!parsed.success) return refuse("invalid", 400);
  const { conversationId, proposalId } = parsed.data;
  const conversation = await store.findConversation(
    getUser(context).id,
    conversationId,
  );
  const proposal =
    conversation && (await stored(store, conversation.id, proposalId));
  if (!conversation || !proposal) return refuse("not-found", 404);
  return { conversationId: conversation.id, proposal };
}

/** The Conversation's Proposal `id` as it's kept now, if it is. */
const stored = async (
  store: ConversationStore,
  conversationId: string,
  id: string,
) => (await store.proposals(conversationId)).find((each) => each.id === id);

/** A Proposal's route's answer: `proposal` as it is for the request now. */
async function answer(
  proposal: StoredProposal,
  conversationId: string,
  { context }: ActionArgs,
  { store, now }: { store: ConversationStore; now: () => Date },
): Promise<Response> {
  return Response.json({
    proposal: shownProposal(proposal, {
      now: now(),
      session: proposalSession(context),
      messages: await store.messages(conversationId),
    }),
  } satisfies ProposalAnswer);
}

/**
 * `POST /assistant/proposals/cancel`'s action: cancels a Proposal of the
 * Session's User's Conversation that's still `to confirm`, for good, and
 * answers it as it is now (`ProposalAnswer`). One that isn't waiting is
 * left as it is. The App is asked nothing: nothing was ever done.
 *
 * It's refused as {@link requested} says.
 */
export function cancelProposalAction({
  store,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
}: ProposalsOptions) {
  return async (args: ActionArgs): Promise<Response> => {
    const found = await requested(args, { store, shellUrl });
    if (found instanceof Response) return found;
    const { conversationId, proposal } = found;

    const cancelled = await store.endProposal(
      conversationId,
      proposal.id,
      "cancelled",
    );
    // One that wasn't waiting may have changed since it was read.
    const current = cancelled
      ? { ...proposal, state: "cancelled" as const }
      : ((await stored(store, conversationId, proposal.id)) ?? proposal);
    return answer(current, conversationId, args, { store, now });
  };
}

/**
 * What a confirmed Proposal came to, from what its App answered `do`:
 *
 * - a result: `done`. One over the result limit isn't kept.
 * - a refusal: `not done`, with the App's reason.
 * - a proposal: what the App would do now isn't what the card showed, so
 *   it did nothing: `out of date`.
 * - a 404 or a 403: `cannot`. A 401: `signed out`.
 * - Maintenance, or a 503, which is the App saying it did nothing (FGA
 *   didn't answer it): `unavailable`.
 * - anything else, when the App may have done it all the same: `unknown`.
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
      return {
        state: "not done",
        why: "refused",
        reason: answered.refusal.message,
      };
    case "proposal":
      return { state: "out of date", changedTo: answered.proposal.summary };
    case "no-such-tool":
    case "not-permitted":
      return { state: "not done", why: "cannot" };
    case "credential":
      return { state: "not done", why: "signed out" };
    case "maintenance":
      return { state: "not done", why: "unavailable" };
    case "unavailable":
      return answered.why === "status" && answered.status === 503
        ? { state: "not done", why: "unavailable" }
        : { state: "unknown" };
  }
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
 * ({@link outcomeOf}).
 *
 * No model is called, so it's free of the Daily limit and allowed past it,
 * and no reply follows: a later reply is told the outcome
 * ({@link laterToldOf}).
 *
 * It's refused as {@link requested} says.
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
    const found = await requested(args, { store, shellUrl });
    if (found instanceof Response) return found;
    const { conversationId, proposal } = found;
    const { id, app, tool } = proposal;
    const current = async () =>
      answer(
        (await stored(store, conversationId, id)) ?? proposal,
        conversationId,
        args,
        { store, now },
      );

    const shown = shownProposal(proposal, {
      now: now(),
      session: proposalSession(args.context),
      messages: await store.messages(conversationId),
    });
    if (shown.state !== "to confirm" && !shown.retriable) return current();
    const asked = now().toISOString();
    if (!(await store.askProposal(conversationId, proposal, asked))) {
      return current();
    }

    const started = performance.now();
    const issued = await credentialFor(args.context, app);
    const answered: ToolOutcome =
      issued.kind === "credential"
        ? await within(waitMs, new AbortController().signal, (waiting) =>
            client.run(
              app,
              {
                name: tool,
                input: proposal.input,
                step: "do",
                key: id,
                fingerprint: proposal.fingerprint,
                asked: {
                  conversation: conversationId,
                  reply: proposal.replyId,
                },
              },
              issued.credential,
              waiting,
            ),
          )
        : { kind: "credential" };
    logToolCall(
      {
        tool,
        app,
        sub: getUser(args.context).id,
        conversation: conversationId,
        reply: proposal.replyId,
        ms: Math.round(performance.now() - started),
        outcome:
          answered.kind === "proposal"
            ? "out_of_date"
            : loggedOutcome(answered),
      },
      levelOf(answered),
    );
    // Lost only to a later Confirm, once this one was given up on.
    await store.settleProposal(conversationId, id, asked, outcomeOf(answered));
    return current();
  };
}

function refuse(error: Refusal["error"], status: number): Response {
  return Response.json({ error } satisfies Refusal, { status });
}
