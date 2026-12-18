import { useCallback, useEffect, useRef, useState } from "react";

import {
  assistantPaths,
  type ConversationDetail,
  type Refusal,
  type RefusalError,
  type ReplyRequest,
  type UnansweredApp,
  type Where,
} from "../index.ts";
import { type EndReason, parseReplyEvents } from "../sse.ts";
import { statusLine } from "./status-line.ts";

/**
 * A reply's state: waiting for its first text, streaming, or ended; or `in
 * flight` on the server, in a Conversation opened mid-reply, when its text
 * shows only once it lands.
 */
export type ReplyStatus = "waiting" | "streaming" | "in flight" | EndReason;

/** How often a Conversation opened mid-reply is fetched again, in ms. */
export const pollEveryMs = 2000;

export type PanelMessage =
  | { key: string; role: "user"; text: string; where: Where }
  | {
      key: string;
      role: "assistant";
      text: string;
      status: ReplyStatus;
      /**
       * The Apps the Assistant is looking in right now, by slug: set by
       * each lookup, in place of the last, and gone once text arrives.
       */
      lookup?: string[];
      /**
       * The page the reply has just asked this tab to open, by name: gone
       * at the next lookup or text.
       */
      opening?: string;
      /** Set once the reply has opened a page in this tab: never saved. */
      opened?: true;
      /** The Apps that answered a finished reply's tool calls, by slug. */
      apps?: string[];
      /** The Apps that didn't answer them. */
      unanswered?: UnansweredApp[];
      /** Set on a finished reply that ran out of length. */
      cutOff?: true;
    };

export interface PanelConversation {
  /** Its id and title, once the reply route has said them. */
  id?: string;
  title?: string;
  messages: PanelMessage[];
  /**
   * The addresses its replies may show as links, as the server last listed
   * them: none until it has.
   */
  links?: string[];
  /** While an earlier Conversation's messages load. */
  loading?: boolean;
}

const empty: PanelConversation = { messages: [] };

/** Clears a reply's status line: it's doing nothing the line would say. */
const noStatusLine = { lookup: undefined, opening: undefined };

/**
 * The Conversation on screen, and sending to it: `send` posts the User's
 * message to the reply route and streams the reply in, read with `fetch`
 * and a body reader. The first reply names the Conversation, and later
 * sends carry it on. `stop` asks the server to stop the reply, which then
 * ends as `stopped`; `tryAgain` replies afresh, in place, to the message
 * before a failed or timed-out reply, or one whose App didn't answer. `open` shows an earlier Conversation
 * to carry on, and `startNew` clears the panel for a new one. `remove`
 * deletes a Conversation.
 *
 * A Conversation opened while its reply is in flight (after a full page
 * load, say) shows "Replying…", and is fetched again every 2 s until the
 * reply lands. Meanwhile `replying` is true, as while a reply streams here,
 * so Send stays disabled and `stop` stops it.
 *
 * A page the reply's stream asks to open is opened with `openPage`, while
 * the reply's Conversation is still the one on screen: only this tab reads
 * the stream, so only it moves. Without `openPage`, nothing opens.
 */
export function useConversation(openPage?: (address: string) => void) {
  const [conversation, setConversation] = useState<PanelConversation>(empty);
  const [streaming, setStreaming] = useState(false);
  /** The Conversation on screen, while its reply is in flight elsewhere. */
  const [polling, setPolling] = useState<string>();
  const replying = streaming || polling !== undefined;
  /**
   * Why the last send was refused, until the next one or another
   * Conversation: `replying` when a reply of the User's is in flight in
   * another tab. A Conversation opened at its cap is `conversation-full`
   * straight away, as a send to it would be.
   */
  const [refusal, setRefusal] = useState<RefusalError>();
  const id = useRef<string | undefined>(undefined);
  const keys = useRef(0);
  /** Counts the Conversations shown, so a stale reply or load is ignored. */
  const shown = useRef(0);
  /** `openPage` as last given, for a reply whose stream began before it. */
  const latestOpenPage = useRef(openPage);
  useEffect(() => {
    latestOpenPage.current = openPage;
  }, [openPage]);

  /**
   * Posts `body`, with the browser's time zone, and streams the reply into
   * message `replyKey`: the
   * refusal, if the send was refused, when nothing was saved.
   */
  const reply = useCallback(
    async (
      replyKey: string,
      body: ReplyRequest,
    ): Promise<RefusalError | undefined> => {
      const sentTo = shown.current;
      setStreaming(true);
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
      let refused: RefusalError | undefined;
      try {
        const response = await fetch(assistantPaths.replies, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...body,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          } satisfies ReplyRequest),
        });
        refused = await refusalOf(response);
        if (refused) {
          // Another Conversation is on screen now: the refusal isn't its.
          if (shown.current === sentTo) setRefusal(refused);
          return refused;
        }
        if (!response.ok || !response.body) {
          throw new Error(`${response.status}`);
        }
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
          } else if (event.type === "links") {
            if (shown.current !== sentTo) continue;
            setConversation((shown) => ({ ...shown, links: event.links }));
          } else if (event.type === "lookup") {
            update((reply) => ({
              ...reply,
              lookup: event.apps,
              opening: undefined,
            }));
          } else if (event.type === "navigate") {
            // Another Conversation is on screen now: the User has left
            // this one, and nothing there would say why the page changed.
            if (shown.current !== sentTo || !latestOpenPage.current) continue;
            latestOpenPage.current(event.address);
            update((reply) => ({
              ...reply,
              opening: event.name,
              opened: true,
            }));
          } else if (event.type === "text") {
            update((reply) => ({
              ...reply,
              text: reply.text + event.text,
              status: "streaming",
              ...noStatusLine,
            }));
          } else {
            ended = true;
            update((reply) => ({
              ...reply,
              status: event.reason,
              ...noStatusLine,
              ...(event.apps && { apps: event.apps }),
              ...(event.unanswered && { unanswered: event.unanswered }),
              ...(event.cutOff && { cutOff: true as const }),
            }));
          }
        }
      } catch (error) {
        console.warn("The Assistant's reply failed:", error);
      } finally {
        if (!ended && !refused) {
          update((reply) => ({
            ...reply,
            status: "failed",
            ...noStatusLine,
          }));
        }
        setStreaming(false);
      }
      return undefined;
    },
    [],
  );

  /** Clears the panel, so the next message starts a new Conversation. */
  const startNew = useCallback(() => {
    shown.current++;
    id.current = undefined;
    setConversation(empty);
    setRefusal(undefined);
    setPolling(undefined);
  }, []);

  /**
   * Sends the User's message: false if it's refused, when it's taken back
   * so the composer can give it back to send again (once a reply in flight
   * elsewhere is done, the Daily limit resets, or to a new Conversation).
   * One whose Conversation is gone (deleted in another tab) quietly clears
   * the panel for a new one.
   */
  const send = useCallback(
    async (text: string, where: Where): Promise<boolean> => {
      // Prefixed apart from the saved messages' ids, which key those
      // loaded with an opened Conversation.
      const userKey = `sent-${++keys.current}`;
      const replyKey = `sent-${++keys.current}`;
      setConversation((shown) => ({
        ...shown,
        messages: [
          ...shown.messages,
          { key: userKey, role: "user", text, where },
          { key: replyKey, role: "assistant", text: "", status: "waiting" },
        ],
      }));
      const sentTo = id.current;
      const refused = await reply(replyKey, {
        ...(sentTo && { conversationId: sentTo }),
        text,
        ...where,
      });
      if (refused === "not-found" && sentTo && id.current === sentTo) {
        // Deleted, maybe in another tab: quietly start a new one, and
        // give the message back to send to it.
        startNew();
        return false;
      }
      if (refused) {
        // Nothing was saved: take back the message and its reply.
        setConversation((shown) => ({
          ...shown,
          messages: shown.messages.filter(
            (message) => message.key !== userKey && message.key !== replyKey,
          ),
        }));
      }
      return refused === undefined;
    },
    [reply, startNew],
  );

  /**
   * Tries the reply `replyKey` again, in place: one that failed, timed
   * out, or had an App that didn't answer.
   */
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
            ? { key: replyKey, role: "assistant", text: "", status: "waiting" }
            : message,
        ),
      }));
      const sentTo = id.current;
      const refused = await reply(replyKey, {
        conversationId: sentTo,
        retry: true,
        text: asked.text,
        ...asked.where,
      });
      if (refused === "not-found" && id.current === sentTo) {
        startNew();
        return;
      }
      if (refused) {
        setConversation((shown) => ({
          ...shown,
          messages: shown.messages.map((message) =>
            message.key === replyKey ? failed : message,
          ),
        }));
      }
    },
    [conversation, reply, startNew],
  );

  const stop = useCallback(async () => {
    try {
      await fetch(assistantPaths.stop, { method: "POST" });
    } catch (error) {
      console.warn("The Assistant's reply couldn't be stopped:", error);
    }
  }, []);

  /**
   * Shows the User's Conversation `id`, titled `title` until it loads, to
   * carry it on. One that's gone (a 404) quietly leaves the panel empty.
   * One with its reply in flight is polled until the reply lands.
   */
  const open = useCallback(async (openId: string, title?: string) => {
    const opening = ++shown.current;
    id.current = openId;
    setConversation({ id: openId, title, messages: [], loading: true });
    setRefusal(undefined);
    setPolling(undefined);
    let loaded: PanelConversation = empty;
    let inFlight = false;
    let full = false;
    try {
      const response = await fetch(assistantPaths.conversation(openId));
      if (response.ok) {
        const detail = (await response.json()) as ConversationDetail;
        loaded = fromDetail(detail);
        inFlight = detail.replying;
        full = detail.full;
      } else if (response.status !== 404) {
        throw new Error(`${response.status}`);
      }
    } catch (error) {
      console.warn("The Assistant's Conversation didn't load:", error);
    }
    if (shown.current !== opening) return;
    id.current = loaded.id;
    setConversation(inFlight ? withReplyInFlight(loaded) : loaded);
    if (inFlight) setPolling(loaded.id);
    if (full) setRefusal("conversation-full");
  }, []);

  // Fetches the Conversation on screen again every 2 s while its reply is
  // in flight, and shows it whole once the reply has landed.
  useEffect(() => {
    if (!polling) return;
    const polled = shown.current;
    let fetching = false;
    const timer = setInterval(async () => {
      if (fetching) return;
      fetching = true;
      try {
        const response = await fetch(assistantPaths.conversation(polling));
        if (shown.current !== polled) return;
        if (response.status === 404) {
          // Deleted elsewhere: the empty state, quietly.
          id.current = undefined;
          setConversation(empty);
          setPolling(undefined);
          return;
        }
        if (!response.ok) throw new Error(`${response.status}`);
        const detail = (await response.json()) as ConversationDetail;
        if (shown.current !== polled || detail.replying) return;
        setConversation(fromDetail(detail));
        setPolling(undefined);
        if (detail.full) setRefusal("conversation-full");
      } catch (error) {
        console.warn("The Assistant's Conversation didn't load:", error);
      } finally {
        fetching = false;
      }
    }, pollEveryMs);
    return () => clearInterval(timer);
  }, [polling]);

  /**
   * Deletes the User's Conversation `deleteId`, for good: whether it was.
   * Deleting the one on screen clears the panel, as `startNew` does.
   */
  const remove = useCallback(
    async (deleteId: string): Promise<boolean> => {
      try {
        const response = await fetch(assistantPaths.conversation(deleteId), {
          method: "DELETE",
        });
        if (!response.ok) throw new Error(`${response.status}`);
      } catch (error) {
        console.warn("The Assistant's Conversation wasn't deleted:", error);
        return false;
      }
      if (id.current === deleteId) startNew();
      return true;
    },
    [startNew],
  );

  const last = conversation.messages.at(-1);
  return {
    conversation,
    replying,
    /** The status line of the reply in flight right now, if it has one. */
    statusLine: last?.role === "assistant" ? statusLine(last) : undefined,
    refusal,
    send,
    stop,
    tryAgain,
    open,
    startNew,
    remove,
  };
}

/** A Conversation from the server, as the panel shows it. */
function fromDetail({ id, title, messages, links }: ConversationDetail) {
  return {
    id,
    title,
    links,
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
            ...(message.apps && { apps: message.apps }),
            ...(message.unanswered && { unanswered: message.unanswered }),
            ...(message.cutOff && { cutOff: true as const }),
          },
    ),
  } satisfies PanelConversation;
}

/** `conversation`, with a reply in flight after its last message. */
function withReplyInFlight(conversation: PanelConversation): PanelConversation {
  return {
    ...conversation,
    messages: [
      ...conversation.messages,
      { key: "in-flight", role: "assistant", text: "", status: "in flight" },
    ],
  };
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
