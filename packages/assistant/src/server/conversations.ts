import { getImpersonation, getUser } from "@poc/auth/react-router.server";
import { proposalSession, shownProposal } from "./proposals.ts";
import type { RouterContextProvider } from "react-router";

import type {
  ConversationDetail,
  ConversationList,
  ConversationMessage,
  Proposal,
  Refusal,
} from "../index.ts";
import { type Navigation, storedLinks } from "./links.ts";
import { dailyLimitOf, isFull, type Limits } from "./limits.ts";
import { fromOrigin } from "@poc/auth/origin";
import { withoutReplaced } from "./replaced.ts";
import type { ConversationStore, Message } from "./store.ts";

export interface ConversationsOptions {
  store: ConversationStore;
  /** The server's clock, for the Daily limit's day and the in-flight marker. */
  now?: () => Date;
  /** The stage's limits. */
  limits: Limits;
  /** The Shell's public URL, its `SHELL_URL`: the only origin served a `DELETE`. */
  shellUrl?: string;
  /**
   * The Apps in the request's User's navigation now, for the links a
   * loaded Conversation's replies may show. Without it, none are links.
   */
  navigation?: Navigation;
}

type LoaderArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
  params: { id?: string };
};

/**
 * `GET /assistant/conversations`'s loader: the Session's User's
 * Conversations (the Impersonated User's during an Impersonation), newest
 * first, and how much of their Daily limit is used, as a percentage, and
 * when it resets, as a `ConversationList`, with whether the Session may
 * delete them and which one is replying. An Impersonator's use counts
 * against the Impersonated User's Daily limit, so it's theirs too.
 */
export function conversationsLoader({
  store,
  now = () => new Date(),
  limits,
}: ConversationsOptions) {
  const limit = limits.dailyLimit;
  return async ({ context }: LoaderArgs): Promise<Response> => {
    const userSub = getUser(context).id;
    const [conversations, dailyLimit, replying] = await Promise.all([
      store.listConversations(userSub),
      dailyLimitOf({ store, userSub, now: now(), limit }),
      store.replying(userSub, now()),
    ]);
    return Response.json(
      {
        conversations: conversations.map(({ id, title, updated }) => ({
          id,
          title,
          updated,
        })),
        dailyLimit,
        deletable: !getImpersonation(context).impersonator,
        ...(replying && { replyingId: replying.conversationId }),
      } satisfies ConversationList,
      { headers: { "Cache-Control": "no-store" } },
    );
  };
}

/**
 * `GET /assistant/conversations/:id`'s loader: the Session's User's
 * Conversation `id`, its messages oldest first (but for a reply Try again
 * has taken the place of), whether a reply is in
 * flight for it, and whether it's reached the Conversation cap, as a
 * `ConversationDetail`, each reply with the Proposal it made as it stands
 * for this Session now (`shownProposal`), with the links its replies may show
 * (`allowedLinks`), worked out from what's stored and the User's navigation
 * now. Another User's Conversation, or a missing one, is a
 * 404.
 */
export function conversationLoader({
  store,
  now = () => new Date(),
  limits,
  navigation = async () => [],
}: ConversationsOptions) {
  const { conversationCap } = limits;
  return async ({ context, params }: LoaderArgs): Promise<Response> => {
    const userSub = getUser(context).id;
    const conversation = params.id
      ? await store.findConversation(userSub, params.id)
      : undefined;
    if (!conversation) {
      return Response.json({ error: "not-found" } satisfies Refusal, {
        status: 404,
      });
    }
    const [messages, proposals, replying, apps] = await Promise.all([
      store.messages(conversation.id),
      store.proposals(conversation.id),
      store.replying(userSub, now()),
      // Without the navigation, the Conversation still loads, with no links.
      navigation(context).catch((error: unknown): readonly string[] => {
        console.error("The Assistant couldn't read the navigation:", error);
        return [];
      }),
    ]);
    return Response.json({
      id: conversation.id,
      title: conversation.title,
      messages: withoutReplaced(messages).map((message) => {
        const proposal = proposals.find(
          ({ replyId }) => replyId === message.id,
        );
        return shown(
          message,
          proposal &&
            shownProposal(proposal, {
              now: now(),
              session: proposalSession(context),
              messages,
            }),
        );
      }),
      links: await storedLinks(store, conversation.id, apps, messages),
      replying: replying?.conversationId === conversation.id,
      full: isFull(messages, conversationCap),
    } satisfies ConversationDetail);
  };
}

/**
 * `DELETE /assistant/conversations/:id`'s action: deletes the Session's
 * User's Conversation `id` and every message in it, for good: a 204. What
 * it spent stays counted against the Daily limit.
 *
 * It's refused with 403 during an Impersonation, so an Impersonator can't
 * delete the User's words, and from another origin; with 404 for another
 * User's Conversation or a missing one; and with 409 `replying` while a
 * reply is in flight for it, so the reply can't write into a deleted
 * Conversation.
 */
export function conversationAction({
  store,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
}: Omit<ConversationsOptions, "limits" | "navigation">) {
  return async ({
    request,
    context,
    params,
  }: LoaderArgs): Promise<Response> => {
    if (request.method !== "DELETE") {
      return new Response(null, { status: 405, headers: { Allow: "DELETE" } });
    }
    if (
      !fromOrigin(request, shellUrl) ||
      getImpersonation(context).impersonator
    ) {
      return new Response(null, { status: 403 });
    }
    const userSub = getUser(context).id;
    const conversation = params.id
      ? await store.findConversation(userSub, params.id)
      : undefined;
    if (!conversation) {
      return Response.json({ error: "not-found" } satisfies Refusal, {
        status: 404,
      });
    }
    const replying = await store.replying(userSub, now());
    if (replying?.conversationId === conversation.id) {
      return Response.json({ error: "replying" } satisfies Refusal, {
        status: 409,
      });
    }
    await store.deleteConversation(userSub, conversation.id);
    return new Response(null, { status: 204 });
  };
}

function shown(message: Message, proposal?: Proposal): ConversationMessage {
  const { id, text, created } = message;
  if (message.role === "user") {
    const { app, location, pageTitle } = message;
    return { id, role: "user", text, created, app, location, pageTitle };
  }
  const { endReason, apps, unanswered, cutOff } = message;
  return {
    id,
    role: "assistant",
    text,
    created,
    endReason,
    ...(apps && { apps }),
    ...(unanswered && { unanswered }),
    ...(cutOff && { cutOff }),
    ...(proposal && { proposal }),
  };
}
