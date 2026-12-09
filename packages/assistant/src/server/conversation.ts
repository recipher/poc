import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import type { ConversationStore, Message } from "./store.ts";

export interface ConversationOptions {
  store: ConversationStore;
  /** The server's clock. */
  now?: () => Date;
}

type LoaderArgs = {
  params: { id?: string };
  context: Readonly<RouterContextProvider>;
};

/**
 * `GET /assistant/conversations/:id`'s loader: the Session's User's
 * Conversation, its messages oldest first, and `replying`, whether a reply
 * is in flight for it. Another User's Conversation, or one that doesn't
 * exist, is 404. A message carries what the panel shows, and not the
 * Impersonator's `sub`, the model or its usage.
 */
export function conversationLoader({
  store,
  now = () => new Date(),
}: ConversationOptions) {
  return async ({ params, context }: LoaderArgs): Promise<Response> => {
    const userSub = getUser(context).id;
    const conversation = params.id
      ? await store.findConversation(userSub, params.id)
      : undefined;
    if (!conversation) return new Response(null, { status: 404 });
    const [messages, replying] = await Promise.all([
      store.messages(conversation.id),
      store.replying(userSub, now()),
    ]);
    return Response.json({
      id: conversation.id,
      title: conversation.title,
      messages: messages.map(shown),
      replying: replying?.conversationId === conversation.id,
    });
  };
}

/** A message as the panel is given it. */
function shown(message: Message) {
  const { id, role, text, created } = message;
  return message.role === "user"
    ? {
        id,
        role,
        text,
        created,
        app: message.app,
        location: message.location,
        pageTitle: message.pageTitle,
      }
    : { id, role, text, created, endReason: message.endReason };
}
