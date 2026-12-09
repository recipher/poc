import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import type {
  ConversationDetail,
  ConversationList,
  ConversationMessage,
  Refusal,
} from "../index.ts";
import { dailyLimitOf, defaultLimits, type Limits } from "./limits.ts";
import type { ConversationStore, Message } from "./store.ts";

export interface ConversationsOptions {
  store: ConversationStore;
  /** The server's clock, for the Daily limit's day and the in-flight marker. */
  now?: () => Date;
  limits?: Partial<Limits>;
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
 * when it resets, as a `ConversationList`. An Impersonator's use counts
 * against the Impersonated User's Daily limit, so it's theirs too.
 */
export function conversationsLoader({
  store,
  now = () => new Date(),
  limits,
}: ConversationsOptions) {
  const { dailyLimit: limit } = { ...defaultLimits, ...limits };
  return async ({ context }: LoaderArgs): Promise<Response> => {
    const userSub = getUser(context).id;
    const [conversations, dailyLimit] = await Promise.all([
      store.listConversations(userSub),
      dailyLimitOf({ store, userSub, now: now(), limit }),
    ]);
    return Response.json(
      {
        conversations: conversations.map(({ id, title, updated }) => ({
          id,
          title,
          updated,
        })),
        dailyLimit,
      } satisfies ConversationList,
      { headers: { "Cache-Control": "no-store" } },
    );
  };
}

/**
 * `GET /assistant/conversations/:id`'s loader: the Session's User's
 * Conversation `id`, its messages oldest first, and whether a reply is in
 * flight for it, as a `ConversationDetail`. Another User's Conversation, or a missing one, is
 * a 404.
 */
export function conversationLoader({
  store,
  now = () => new Date(),
}: ConversationsOptions) {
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
    const [messages, replying] = await Promise.all([
      store.messages(conversation.id),
      store.replying(userSub, now()),
    ]);
    return Response.json({
      id: conversation.id,
      title: conversation.title,
      messages: messages.map(shown),
      replying: replying?.conversationId === conversation.id,
    } satisfies ConversationDetail);
  };
}

/** A message as the panel shows it. */
function shown(message: Message): ConversationMessage {
  const { id, text, created } = message;
  if (message.role === "user") {
    const { app, location, pageTitle } = message;
    return { id, role: "user", text, created, app, location, pageTitle };
  }
  return { id, role: "assistant", text, created, endReason: message.endReason };
}
