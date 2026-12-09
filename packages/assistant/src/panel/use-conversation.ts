import { useCallback, useRef, useState } from "react";

import {
  assistantPaths,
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
}

const empty: PanelConversation = { messages: [] };

/**
 * The Conversation on screen, and sending to it: `send` posts the User's
 * message to the reply route and streams the reply in, read with `fetch`
 * and a body reader. The first reply names the Conversation, and later
 * sends carry it on.
 */
export function useConversation() {
  const [conversation, setConversation] = useState<PanelConversation>(empty);
  const [replying, setReplying] = useState(false);
  /** Why the last send was refused, until the next one or a new Conversation. */
  const [refusal, setRefusal] = useState<RefusalError>();
  const id = useRef<string | undefined>(undefined);
  const keys = useRef(0);

  const send = useCallback(async (text: string, where: Where) => {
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
        setRefusal(refused);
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

  /** Clears the panel to an empty Conversation, for the next send to make. */
  const startNew = useCallback(() => {
    id.current = undefined;
    setConversation(empty);
    setRefusal(undefined);
  }, []);

  return { conversation, replying, refusal, send, startNew };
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
