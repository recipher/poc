import { useCallback, useEffect, useRef, useState } from "react";

import {
  assistantPaths,
  type Confirmable,
  type ProposalRequest,
  type ConversationDetail,
  type Proposal,
  type ProposalAnswer,
  proposalFields,
  type Refusal,
  type RefusalError,
  type ReplyRequest,
  type UnansweredApp,
  unknownProposal,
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
      /** The Proposal the reply made, for its card. */
      proposal?: Proposal;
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
 * deletes a Conversation. A reply's Proposal shows on its card, to confirm
 * until `cancelProposal` cancels it, `confirmProposal` confirms it, the
 * server takes another message, or its reply ends other than `complete`.
 * A card left asking its App, with no Confirm of this tab's waiting on the
 * answer, is fetched again every 2 s until the server says what became of
 * it.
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
  /**
   * What the last Confirm or Cancel came to, for the live region, until
   * the next message or another Conversation.
   */
  const [outcome, setOutcome] = useState<Proposal>();
  /** The Proposals a Confirm of this tab's is waiting on the server for. */
  const [confirming, setConfirming] = useState<readonly string[]>([]);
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
      setOutcome(undefined);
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
            // eslint-disable-next-line poc/no-date-format -- Asks the browser for its zone, and writes no date.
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
              // The message is saved, which replaces any card that waited.
              messages: shown.messages.map((message) =>
                message.role === "assistant" && message.key !== replyKey
                  ? {
                      ...message,
                      proposal: outOfDate(message.proposal, "replaced"),
                    }
                  : message,
              ),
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
          } else if (event.type === "proposal") {
            update((reply) => ({ ...reply, proposal: event.proposal }));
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
              // One counts only if its reply ended `complete`.
              ...(event.reason !== "complete" && {
                proposal: outOfDate(reply.proposal, "never confirmed"),
              }),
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
            proposal: outOfDate(reply.proposal, "never confirmed"),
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
    setOutcome(undefined);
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

  /** Shows `proposal` on its card, wherever its reply is on screen. */
  const showProposal = useCallback((proposal: Proposal) => {
    setConversation((shown) => ({
      ...shown,
      messages: shown.messages.map((message) =>
        message.role === "assistant" && message.proposal?.id === proposal.id
          ? { ...message, proposal }
          : message,
      ),
    }));
  }, []);

  /**
   * Cancels the Conversation's Proposal `proposalId`, and shows it as the
   * server then has it, and says so. Nothing changes if the server can't
   * be reached.
   */
  const cancelProposal = useCallback(
    async (proposalId: string) => {
      const conversationId = id.current;
      if (!conversationId) return;
      const sentTo = shown.current;
      try {
        const response = await postProposal(assistantPaths.cancelProposal, {
          conversationId,
          proposalId,
        });
        if (!response.ok) throw new Error(`${response.status}`);
        const { proposal } = (await response.json()) as ProposalAnswer;
        if (shown.current !== sentTo) return;
        showProposal(proposal);
        setOutcome(proposal);
      } catch (error) {
        console.warn("The Assistant's Proposal wasn't cancelled:", error);
      }
    },
    [showProposal],
  );

  /**
   * Confirms the Proposal `confirmed`, or tries it again: its card reads
   * asking at once, so it can't be pressed twice, then as the server
   * answers. Only the ids are sent.
   *
   * Where the server gives no answer, nobody can tell whether it was done,
   * and the card says so, with Try again. Where the Shell has signed the
   * User out, it answers with a redirect to its sign-in, having asked no
   * App: nothing was done. Where it refuses the request, the card goes
   * back to how it was.
   */
  const confirmProposal = useCallback(
    async (confirmed: Confirmable) => {
      const conversationId = id.current;
      if (!conversationId) return;
      const sentTo = shown.current;
      const fields = proposalFields(confirmed);
      const { id: proposalId } = fields;
      /** Shows what it came to, and says it, if it's still on screen. */
      const settle = (proposal: Proposal) => {
        if (shown.current !== sentTo) return;
        showProposal(proposal);
        setOutcome(proposal);
      };
      setOutcome(undefined);
      setConfirming((ids) => [...ids, proposalId]);
      showProposal({ ...fields, state: "asking", link: confirmed.link });
      try {
        const response = await postProposal(assistantPaths.confirmProposal, {
          conversationId,
          proposalId,
        });
        if (response.ok) {
          settle(((await response.json()) as ProposalAnswer).proposal);
        } else if (response.type === "opaqueredirect") {
          // The route never redirects: only the Shell's sign-in does.
          settle({ ...fields, state: "not done", why: "signed out" });
        } else if (response.status < 500) {
          // Refused before anything was asked: as it was.
          if (shown.current === sentTo) showProposal(confirmed);
        } else {
          throw new Error(`${response.status}`);
        }
      } catch (error) {
        console.warn("The Assistant's Proposal got no answer:", error);
        settle(unknownProposal(confirmed, true));
      } finally {
        setConfirming((ids) => ids.filter((each) => each !== proposalId));
      }
    },
    [showProposal],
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
    setOutcome(undefined);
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

  // Fetches the Conversation again every 2 s while a card of its reads
  // asking with nothing here waiting on the answer: confirmed in another
  // tab, or before a reload. The server gives up on it itself, in time.
  const askingElsewhere = conversation.messages.some(
    (message) =>
      message.role === "assistant" &&
      message.proposal?.state === "asking" &&
      !confirming.includes(message.proposal.id),
  );
  const conversationId = conversation.id;
  useEffect(() => {
    if (!askingElsewhere || !conversationId) return;
    const polled = shown.current;
    let fetching = false;
    const timer = setInterval(async () => {
      if (fetching) return;
      fetching = true;
      try {
        const response = await fetch(
          assistantPaths.conversation(conversationId),
        );
        if (shown.current !== polled) return;
        if (response.status === 404) {
          // Deleted elsewhere: the empty state, quietly, and no more asking.
          id.current = undefined;
          setConversation(empty);
          return;
        }
        if (!response.ok) throw new Error(`${response.status}`);
        const detail = (await response.json()) as ConversationDetail;
        if (shown.current !== polled) return;
        for (const message of detail.messages) {
          if (message.role !== "assistant" || !message.proposal) continue;
          if (message.proposal.state === "asking") continue;
          showProposal(message.proposal);
        }
      } catch (error) {
        console.warn("The Assistant's Proposal didn't load:", error);
      } finally {
        fetching = false;
      }
    }, pollEveryMs);
    return () => clearInterval(timer);
  }, [askingElsewhere, conversationId, showProposal]);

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
    /** The Proposal waiting to be confirmed, if one is. */
    waiting:
      last?.role === "assistant" && last.proposal?.state === "to confirm"
        ? last.proposal
        : undefined,
    /** What the last Confirm came to, if one has since the last message. */
    outcome,
    refusal,
    send,
    stop,
    cancelProposal,
    confirmProposal,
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
            ...(message.proposal && { proposal: message.proposal }),
          },
    ),
  } satisfies PanelConversation;
}

/**
 * Posts a Proposal's ids to one of its routes, `path`. A redirect isn't
 * followed: the Shell's sign-in answers a signed-out request with one back
 * to the route itself, which a browser would follow without end.
 */
function postProposal(path: string, ids: ProposalRequest): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ids),
    redirect: "manual",
  });
}

/** `proposal`, out of date for `why` if it was still to confirm. */
function outOfDate(
  proposal: Proposal | undefined,
  why: "replaced" | "never confirmed",
): Proposal | undefined {
  return proposal?.state === "to confirm"
    ? { ...proposalFields(proposal), state: "out of date", why }
    : proposal;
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
