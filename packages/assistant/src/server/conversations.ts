import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import type {
  ConversationDetail,
  ConversationList,
  ConversationMessage,
  Refusal,
} from "../index.ts";
import type { ConversationStore, Message } from "./store.ts";

export interface ConversationsOptions {
  store: ConversationStore;
}

type LoaderArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
  params: { id?: string };
};

/**
 * `GET /assistant/conversations`'s loader: the Session's User's
 * Conversations (the Impersonated User's during an Impersonation), newest
 * first, as a `ConversationList`.
 */
export function conversationsLoader({ store }: ConversationsOptions) {
  return async ({ context }: LoaderArgs): Promise<Response> => {
    const conversations = await store.listConversations(getUser(context).id);
    return Response.json({
      conversations: conversations.map(({ id, title, updated }) => ({
        id,
        title,
        updated,
      })),
    } satisfies ConversationList);
  };
}

/**
 * `GET /assistant/conversations/:id`'s loader: the Session's User's
 * Conversation `id` and its messages, oldest first, as a
 * `ConversationDetail`. Another User's Conversation, or a missing one, is
 * a 404.
 */
export function conversationLoader({ store }: ConversationsOptions) {
  return async ({ context, params }: LoaderArgs): Promise<Response> => {
    const conversation = params.id
      ? await store.findConversation(getUser(context).id, params.id)
      : undefined;
    if (!conversation) {
      return Response.json({ error: "not-found" } satisfies Refusal, {
        status: 404,
      });
    }
    const messages = await store.messages(conversation.id);
    return Response.json({
      id: conversation.id,
      title: conversation.title,
      messages: messages.map(shown),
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
