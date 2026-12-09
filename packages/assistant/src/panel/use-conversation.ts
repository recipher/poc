import { useCallback, useRef, useState } from "react";

import {
  assistantPaths,
  type Refusal,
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

/**
 * Why the panel can't send now: `replying`, a reply of the User's is in
 * flight in another tab.
 */
export type Notice = "replying";

const empty: PanelConversation = { messages: [] };

/**
 * The Conversation on screen, and sending to it: `send` posts the User's
 * message to the reply route and streams the reply in, read with `fetch`
 * and a body reader. The first reply names the Conversation, and later
 * sends carry it on. `stop` asks the server to stop the reply, which then
 * ends as `stopped`; `tryAgain` replies afresh, in place, to the message
 * before a failed or timed-out reply.
 */
export function useConversation() {
  const [conversation, setConversation] = useState<PanelConversation>(empty);
  const [replying, setReplying] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const id = useRef<string | undefined>(undefined);
  const keys = useRef(0);

  /**
   * Posts `body` and streams the reply into message `replyKey`: false if
   * the send is refused because a reply is in flight elsewhere.
   */
  const reply = useCallback(
    async (replyKey: string, body: ReplyRequest): Promise<boolean> => {
      setReplying(true);
      setNotice(undefined);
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
      let refused = false;
      try {
        const response = await fetch(assistantPaths.replies, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (
          response.status === 409 &&
          (await refusal(response)) === "replying"
        ) {
          refused = true;
          return false;
        }
        if (!response.ok || !response.body) {
          throw new Error(`${response.status}`);
        }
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
        if (!ended && !refused) {
          update((reply) => ({ ...reply, status: "failed" }));
        }
        setReplying(false);
      }
      return true;
    },
    [],
  );

  /** Sends the User's message: false if it's refused, and not shown. */
  const send = useCallback(
    async (text: string, where: Where): Promise<boolean> => {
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
      const sent = await reply(replyKey, {
        ...(id.current && { conversationId: id.current }),
        text,
        ...where,
      });
      if (!sent) {
        setNotice("replying");
        setConversation((shown) => ({
          ...shown,
          messages: shown.messages.filter(
            (message) => message.key !== userKey && message.key !== replyKey,
          ),
        }));
      }
      return sent;
    },
    [reply],
  );

  /** Tries the failed or timed-out reply `replyKey` again, in place. */
  const tryAgain = useCallback(
    async (replyKey: string) => {
      const { messages } = conversation;
      const index = messages.findIndex((message) => message.key === replyKey);
      const asked = messages[index - 1];
      if (!id.current || asked?.role !== "user") return;
      const failed = messages[index];
      setConversation((shown) => ({
        ...shown,
        messages: shown.messages.map((message) =>
          message.key === replyKey
            ? { ...message, text: "", status: "waiting" }
            : message,
        ),
      }));
      const sent = await reply(replyKey, {
        conversationId: id.current,
        retry: true,
        text: asked.text,
        ...asked.where,
      });
      if (!sent) {
        setNotice("replying");
        setConversation((shown) => ({
          ...shown,
          messages: shown.messages.map((message) =>
            message.key === replyKey ? failed : message,
          ),
        }));
      }
    },
    [conversation, reply],
  );

  const stop = useCallback(async () => {
    try {
      await fetch(assistantPaths.stop, { method: "POST" });
    } catch (error) {
      console.warn("The Assistant's reply couldn't be stopped:", error);
    }
  }, []);

  return { conversation, replying, notice, send, stop, tryAgain };
}

/** A refusal's `error`, if the response has one. */
async function refusal(response: Response) {
  try {
    return ((await response.json()) as Refusal).error;
  } catch {
    return undefined;
  }
}
