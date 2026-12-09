import { useCallback, useRef, useState } from "react";

import {
  assistantPaths,
  type ConversationDetail,
  type Refusal,
  type RefusalError,
  type ReplyRequest,
  type Where,
} from "../index.ts";
import { type EndReason, parseReplyEvents } from "../sse.ts";

/** A reply's state: waiting for its first text, streaming, or ended. */
export type ReplyStatus = "waiting" | "streaming" | EndReason;

export type PanelMessage =
  | { key: string; role: "user"; text: string; where: Where }
  | { key: string; role: "assistant"; text: string; status: ReplyStatus };

export interface PanelConversation {
  /** Its id and title, once the reply route has said them. */
  id?: string;
  title?: string;
  messages: PanelMessage[];
  /** While an earlier Conversation's messages load. */
  loading?: boolean;
}

const empty: PanelConversation = { messages: [] };

/**
 * The Conversation on screen, and sending to it: `send` posts the User's
 * message to the reply route and streams the reply in, read with `fetch`
 * and a body reader. The first reply names the Conversation, and later
 * sends carry it on. `open` shows an earlier Conversation to carry on, and
 * `startNew` clears the panel for a new one.
 */
export function useConversation() {
  const [conversation, setConversation] = useState<PanelConversation>(empty);
  const [replying, setReplying] = useState(false);
  /** Why the last send was refused, until the next one or a new Conversation. */
  const [refusal, setRefusal] = useState<RefusalError>();
  const id = useRef<string | undefined>(undefined);
  const keys = useRef(0);
  /** Counts the Conversations shown, so a stale reply or load is ignored. */
  const shown = useRef(0);

  const send = useCallback(async (text: string, where: Where) => {
    const sentTo = shown.current;
    const userKey = `m${++keys.current}`;
    const replyKey = `m${++keys.current}`;
    setConversation((shown) => ({
      ...shown,
      messages: [
        ...shown.messages,
        { key: userKey, role: "user", text, where },
        { key: replyKey, role: "assistant", text: "", status: "waiting" },
      ],
    }));
    setReplying(true);
    setRefusal(undefined);

    const update = (
      change: (reply: PanelMessage & { role: "assistant" }) => PanelMessage,
    ) =>
      setConversation((shown) => ({
        ...shown,
        messages: shown.messages.map((message) =>
          message.key === replyKey && message.role === "assistant"
            ? change(message)
            : message,
        ),
      }));

    let ended = false;
    try {
      const body: ReplyRequest = {
        ...(id.current && { conversationId: id.current }),
        text,
        ...where,
      };
      const response = await fetch(assistantPaths.replies, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const refused = await refusalOf(response);
      if (refused) {
        // Nothing was saved: take back the message and its reply.
        ended = true;
        // Another Conversation is on screen now: the refusal isn't its.
        if (shown.current === sentTo) setRefusal(refused);
        setConversation((shown) => ({
          ...shown,
          messages: shown.messages.filter(
            (message) => message.key !== userKey && message.key !== replyKey,
          ),
        }));
        return;
      }
      if (!response.ok || !response.body) throw new Error(`${response.status}`);
      for await (const event of parseReplyEvents(response.body)) {
        if (event.type === "conversation") {
          // Another Conversation is on screen now: it isn't this one.
          if (shown.current !== sentTo) continue;
          id.current = event.id;
          setConversation((shown) => ({
            ...shown,
            id: event.id,
            title: event.title,
          }));
        } else if (event.type === "text") {
          update((reply) => ({
            ...reply,
            text: reply.text + event.text,
            status: "streaming",
          }));
        } else {
          ended = true;
          update((reply) => ({ ...reply, status: event.reason }));
        }
      }
    } catch (error) {
      console.warn("The Assistant's reply failed:", error);
    } finally {
      if (!ended) update((reply) => ({ ...reply, status: "failed" }));
      setReplying(false);
    }
  }, []);

  /** Clears the panel, so the next message starts a new Conversation. */
  const startNew = useCallback(() => {
    shown.current++;
    id.current = undefined;
    setConversation(empty);
    setRefusal(undefined);
  }, []);

  /**
   * Shows the User's Conversation `id`, titled `title` until it loads, to
   * carry it on. One that's gone (a 404) quietly leaves the panel empty.
   */
  const open = useCallback(async (openId: string, title?: string) => {
    const opening = ++shown.current;
    id.current = openId;
    setConversation({ id: openId, title, messages: [], loading: true });
    setRefusal(undefined);
    let loaded: PanelConversation = empty;
    try {
      const response = await fetch(assistantPaths.conversation(openId));
      if (response.ok) {
        loaded = fromDetail((await response.json()) as ConversationDetail);
      } else if (response.status !== 404) {
        throw new Error(`${response.status}`);
      }
    } catch (error) {
      console.warn("The Assistant's Conversation didn't load:", error);
    }
    if (shown.current !== opening) return;
    id.current = loaded.id;
    setConversation(loaded);
  }, []);

  return { conversation, replying, refusal, send, open, startNew };
}

/** A Conversation from the server, as the panel shows it. */
function fromDetail({ id, title, messages }: ConversationDetail) {
  return {
    id,
    title,
    messages: messages.map((message): PanelMessage =>
      message.role === "user"
        ? {
            key: message.id,
            role: "user",
            text: message.text,
            where: {
              app: message.app,
              location: message.location,
              pageTitle: message.pageTitle,
            },
          }
        : {
            key: message.id,
            role: "assistant",
            text: message.text,
            status: message.endReason,
          },
    ),
  } satisfies PanelConversation;
}

/** The reply route's refusal, if it refused with one. */
async function refusalOf(
  response: Response,
): Promise<RefusalError | undefined> {
  if (response.ok) return undefined;
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    return undefined;
  }
  try {
    return ((await response.json()) as Partial<Refusal>).error;
  } catch {
    return undefined;
  }
}
