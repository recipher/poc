import { fromOrigin } from "@poc/auth/origin";
import {
  getImpersonation,
  getSid,
  getUser,
} from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";
import { z } from "zod";

import {
  type Proposal,
  type ProposalAnswer,
  proposalMinutes,
  type Refusal,
} from "../index.ts";
import { withoutReplaced } from "./replaced.ts";
import type { ConversationStore, Message, StoredProposal } from "./store.ts";

/** How long a Proposal waits to be confirmed, in ms. */
const proposalWaitsMs = proposalMinutes * 60 * 1000;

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
  "Not proposed: one at a time. A card is already waiting for the User in this reply.";

/**
 * What the model is told, in a later reply, of a Proposal an earlier one
 * made: by then it has been cancelled, or is out of date.
 */
export function laterSentenceFor(proposal: StoredProposal | undefined): string {
  return proposal?.state === "cancelled"
    ? "The User cancelled this. Nothing was done."
    : "The User didn't confirm this, and it's out of date. Nothing was done.";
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

/**
 * `proposal` as the panel shows it to `session` at `now`, given its
 * Conversation's `messages`. One kept as `to confirm` still waits only:
 *
 * - while its reply is the Conversation's last message, with no reply
 *   having replaced it: otherwise it's out of date, `replaced`;
 * - if that reply ended `complete`;
 * - within `proposalMinutes` of being made;
 * - in the Session that made it, so not after sign-out, and under the same
 *   Impersonator, or none, so not once an Impersonation has ended.
 *
 * Failing any of the last three, it's out of date, `never confirmed`.
 */
export function shownProposal(
  proposal: StoredProposal,
  {
    now,
    session,
    messages,
  }: { now: Date; session: ProposalSession; messages: Message[] },
): Proposal {
  const { id, app, action, summary, state } = proposal;
  const shown = { id, app, action, summary };
  if (state === "cancelled") return { ...shown, state };
  const last = withoutReplaced(messages).at(-1);
  if (state === "out of date" || last?.id !== proposal.replyId) {
    return { ...shown, state: "out of date", why: "replaced" };
  }
  const waits =
    last.role === "assistant" &&
    last.endReason === "complete" &&
    now.getTime() - new Date(proposal.created).getTime() < proposalWaitsMs &&
    proposal.sid !== undefined &&
    proposal.sid === session.sid &&
    proposal.impersonatorSub === session.impersonatorSub;
  return waits
    ? { ...shown, state: "to confirm" }
    : { ...shown, state: "out of date", why: "never confirmed" };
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

type ActionArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
};

const cancelRequest = z.object({
  conversationId: z.string().min(1).max(64),
  proposalId: z.string().min(1).max(64),
});

/**
 * `POST /assistant/proposals/cancel`'s action: cancels a Proposal of the
 * Session's User's Conversation that's still `to confirm`, for good, and
 * answers it as it is now (`ProposalAnswer`). One that isn't waiting is
 * left as it is. The App is asked nothing: nothing was ever done.
 *
 * It's refused with 403 from another origin, 400 `invalid` for a body
 * that isn't a `CancelProposalRequest`, and 404 `not-found` for another
 * User's Conversation, a missing one, or no such Proposal in it.
 */
export function cancelProposalAction({
  store,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
}: ProposalsOptions) {
  return async ({ request, context }: ActionArgs): Promise<Response> => {
    if (!fromOrigin(request, shellUrl)) {
      return new Response(null, { status: 403 });
    }
    const parsed = cancelRequest.safeParse(
      await request.json().catch(() => undefined),
    );
    if (!parsed.success) return refuse("invalid", 400);
    const { conversationId, proposalId } = parsed.data;

    const conversation = await store.findConversation(
      getUser(context).id,
      conversationId,
    );
    const proposal =
      conversation &&
      (await store.proposals(conversation.id)).find(
        ({ id }) => id === proposalId,
      );
    if (!conversation || !proposal) return refuse("not-found", 404);

    const cancelled = await store.endProposal(
      conversation.id,
      proposal.id,
      "cancelled",
    );
    // One that wasn't waiting may have changed since it was read.
    const current = cancelled
      ? { ...proposal, state: "cancelled" as const }
      : ((await store.proposals(conversation.id)).find(
          ({ id }) => id === proposalId,
        ) ?? proposal);
    return Response.json({
      proposal: shownProposal(current, {
        now: now(),
        session: proposalSession(context),
        messages: await store.messages(conversation.id),
      }),
    } satisfies ProposalAnswer);
  };
}

function refuse(error: Refusal["error"], status: number): Response {
  return Response.json({ error } satisfies Refusal, { status });
}
