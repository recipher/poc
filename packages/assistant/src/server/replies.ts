import { fromOrigin } from "@poc/auth/origin";
import {
  credentialFor,
  getImpersonation,
  getUser,
} from "@poc/auth/react-router.server";
import { findApp } from "@poc/chrome/apps";
import {
  logToolCall as logToolCallLine,
  type ToolCallLog,
  type ToolCallLogLevel,
} from "@poc/tools";
import { monotonicFactory } from "ulid";
import { z } from "zod";

import {
  messageLimit,
  holdsItsReply,
  type RefusalError,
  worthTryingAgain,
} from "../index.ts";
import { assistantDefaults } from "../infra.ts";
import { type ActionArgs, refusal } from "./action.ts";
import { dayOf, isFull, type Limits } from "./limits.ts";
import { type Navigation, navigationOf } from "./links.ts";
import type { Model } from "./model.ts";
import { openPageTool } from "./open-page.ts";
import { knownTimeZone } from "./prompt.ts";
import { proposalSession, putProposalsOutOfDate } from "./proposals.ts";
import { withoutReplaced } from "./replaced.ts";
import { replier } from "./reply.ts";
import {
  type Conversation,
  type ConversationStore,
  type Message,
  titleOf,
} from "./store.ts";
import { toolCallWaitMs } from "./tool-calls.ts";
import { toolGatherer, type ToolGathererOptions } from "./tools.ts";

/** How often a keep-alive goes down the stream, in ms. */
export const pingEveryMs = 15_000;

/** The Shell's timeout, in ms, unless it's given another. */
export const shellTimeoutMs = assistantDefaults.timeoutMs;

/** How often a reply checks whether it's been stopped, in ms. */
export const stopCheckEveryMs = 1_000;

const replyRequest = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  text: z.string().refine((text) => text.trim() !== ""),
  app: z.string().refine((slug) => findApp(slug) !== undefined),
  location: z.string().min(1).max(2048),
  pageTitle: z.string().max(512),
  /**
   * Tries the Conversation's last reply again, where it failed, timed out
   * or had an App that didn't answer: the User's message, `text`, isn't
   * saved again.
   */
  retry: z.literal(true).optional(),
  /** The browser's time zone: one the server doesn't know is taken as UTC. */
  timeZone: z.unknown().optional().transform(knownTimeZone),
});

type ReplyRequest = z.infer<typeof replyRequest>;

export interface RepliesOptions {
  store: ConversationStore;
  model: Model;
  /** The server's clock. */
  now?: () => Date;
  /** The Shell's public URL, its `SHELL_URL`: the only origin served. */
  shellUrl?: string;
  /** How often a keep-alive is sent, in ms: every 15 s by default. */
  pingEveryMs?: number;
  /** The stage's limits. */
  limits: Limits;
  /**
   * The Shell's server timeout, in ms, from infra (`ASSISTANT_TIMEOUT_MS`):
   * 120 s by default. A reply is cut off as
   * `timed out` at 90% of it, leaving time to save it before the server
   * gives up, and the in-flight marker expires at it.
   */
  timeoutMs?: number;
  /** How often a reply checks whether it's been stopped, in ms: every 1 s. */
  stopCheckEveryMs?: number;
  /**
   * The Apps that offer Tools and how they're reached (`ToolGathererOptions`
   * says what each holds). Without it, a reply looks nothing up.
   */
  tools?: Omit<ToolGathererOptions, "now">;
  /**
   * How long each tool call waits for its App, in ms: 20 s by default.
   * Nobody retries inside a reply.
   */
  toolCallWaitMs?: number;
  /**
   * Told of each tool call: what `ToolCallLog` holds, never its input or
   * result, and its level, a warning or an error for one that wasn't
   * answered, and a warning for one the Shell answered itself. A line of
   * JSON by default.
   */
  logToolCall?: (entry: ToolCallLog, level: ToolCallLogLevel) => void;
  /**
   * The Apps in the request's User's navigation now, for the links the
   * reply may show (`allowedLinks`) and the pages it may open. Without it,
   * none are links, and `open_page` isn't offered.
   */
  navigation?: Navigation;
}

/**
 * `POST /assistant/replies`'s action: saves the User's message to their
 * Conversation (a new one without `conversationId`), then streams the
 * model's reply as SSE (`../sse.ts`) and saves it once, when it ends. A
 * message to an existing Conversation, or Try again, puts any Proposal
 * still waiting there out of date.
 *
 * The Conversation is the Session's User's: the Impersonated User's during
 * an Impersonation, with the Impersonator's `sub` on the message. The
 * model gets the fixed system prompt and the history, each User turn after
 * its context line.
 *
 * A client disconnect is ignored: the reply runs on and is saved, since
 * nothing in the stream's life depends on the client reading it.
 */
export function repliesAction({
  store,
  model,
  now = () => new Date(),
  shellUrl = process.env.SHELL_URL,
  pingEveryMs: pingEvery = pingEveryMs,
  limits,
  timeoutMs = shellTimeoutMs,
  stopCheckEveryMs: stopCheckEvery = stopCheckEveryMs,
  tools,
  toolCallWaitMs: toolCallWait = toolCallWaitMs,
  logToolCall = logToolCallLine,
  navigation,
}: RepliesOptions) {
  const { dailyLimit, conversationCap } = limits;
  const nextId = monotonicFactory();
  const newId = () => nextId(now().getTime());
  const gatherer = tools && toolGatherer({ ...tools, now });
  const reply = replier({
    store,
    model,
    now,
    newId,
    limits,
    pingEveryMs: pingEvery,
    cutOffMs: timeoutMs * 0.9,
    stopCheckEveryMs: stopCheckEvery,
    tools,
    gatherer,
    toolCallWaitMs: toolCallWait,
    logToolCall,
    // `open_page`, where the Shell knows the User's navigation.
    ownTools: navigation ? [openPageTool] : [],
  });

  return async ({ request, context }: ActionArgs): Promise<Response> => {
    if (!fromOrigin(request, shellUrl)) {
      return new Response(null, { status: 403 });
    }
    const parsed = await parse(request);
    if (typeof parsed === "string") return refusal(parsed, 400);

    const userSub = getUser(context).id;
    const impersonatorSub = getImpersonation(context).impersonator?.id;
    const created = now().toISOString();

    const spent = await store.dailySpend(userSub, dayOf(now()));
    if (spent >= dailyLimit) return refusal("daily-limit", 429);

    let conversation: Conversation;
    let history: Message[] = [];
    if (parsed.conversationId) {
      const found = await store.findConversation(
        userSub,
        parsed.conversationId,
      );
      if (!found) return refusal("not-found", 404);
      conversation = found;
      history = await store.messages(found.id);
      if (isFull(history, conversationCap)) {
        return refusal("conversation-full", 409);
      }
      if (parsed.retry && !canTryAgain(history)) return refusal("invalid", 400);
    } else if (parsed.retry) {
      return refusal("invalid", 400);
    } else {
      conversation = {
        id: newId(),
        userSub,
        title: titleOf(parsed.text),
        created,
        updated: created,
      };
    }

    // In the order they're kept: the reply's id is its message's, and its
    // tool calls' ids follow.
    const messageId = newId();
    const replyId = newId();
    const started = await store.startReply(
      userSub,
      {
        conversationId: conversation.id,
        replyId,
        expires: new Date(now().getTime() + timeoutMs),
      },
      now(),
    );
    if (!started) return refusal("replying", 409);

    const message: Message = {
      id: messageId,
      role: "user",
      text: parsed.text,
      created,
      app: parsed.app,
      location: parsed.location,
      pageTitle: parsed.pageTitle,
      timeZone: parsed.timeZone,
      ...(impersonatorSub && { impersonatorSub }),
    };
    // A Conversation deleted since it was found takes nothing more.
    let saved: boolean;
    // Try again can't replace a reply whose Proposal the User confirmed.
    let held: boolean;
    try {
      if (parsed.retry) {
        saved = await store.touchConversation(
          userSub,
          conversation.id,
          created,
        );
      } else {
        if (!parsed.conversationId) {
          await store.createConversation(conversation);
        }
        saved = await store.addMessage(userSub, conversation.id, message);
      }
      // A Proposal waits only until the User's next message, or until Try
      // again replaces its reply.
      if (saved && parsed.conversationId) {
        await putProposalsOutOfDate(store, conversation.id);
      }
      // Asked once nothing waits any more, so a Confirm can't slip in
      // between: it has either asked its App by now, or never will.
      held =
        saved &&
        parsed.retry === true &&
        (await holdsLastReply(store, conversation.id, history));
    } catch (error) {
      await store.endReply(userSub, replyId);
      throw error;
    }
    if (!saved || held) {
      await store.endReply(userSub, replyId);
      return held ? refusal("invalid", 400) : refusal("not-found", 404);
    }

    const stream = replyStream();
    void reply({
      conversation,
      replyId,
      // Try again takes the old reply's place: it's no part of the history.
      messages: withoutReplaced(
        parsed.retry ? history.slice(0, -1) : [...history, message],
      ),
      spent,
      // Read now: the request's context is the middleware's for this request.
      credential: (app) => credentialFor(context, app),
      session: proposalSession(context),
      navigableApps: navigation
        ? navigationOf(navigation, context)
        : Promise.resolve([]),
      send: stream.send,
    }).finally(stream.close);
    return new Response(stream.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  };
}

/** The request's body, or why it's refused. */
async function parse(request: Request): Promise<ReplyRequest | RefusalError> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return "invalid";
  }
  const result = replyRequest.safeParse(body);
  if (!result.success) return "invalid";
  if (result.data.text.length > messageLimit) return "message-too-long";
  return result.data;
}

/**
 * Whether a Proposal of the Conversation's last reply holds it in place
 * (`holdsItsReply`), so Try again can't replace it.
 */
async function holdsLastReply(
  store: ConversationStore,
  conversationId: string,
  history: Message[],
): Promise<boolean> {
  const last = history.at(-1);
  return (await store.proposals(conversationId)).some(
    ({ replyId, state }) => replyId === last?.id && holdsItsReply(state),
  );
}

/**
 * Whether the Conversation's last reply failed, timed out, or had an App
 * that didn't answer for a reason other than Maintenance. A reply whose
 * Proposal the User confirmed is held all the same (`holdsLastReply`).
 */
function canTryAgain(history: Message[]): boolean {
  const last = history.at(-1);
  return (
    last?.role === "assistant" &&
    (last.endReason === "failed" ||
      last.endReason === "timed out" ||
      worthTryingAgain(last.unanswered ?? []))
  );
}

/**
 * The response's body, fed by `send`. Once the client goes, `send` drops
 * what it's given rather than throwing, so the reply runs on.
 */
function replyStream() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      open = false;
    },
  });
  return {
    body,
    send(chunk: string) {
      if (!open) return;
      try {
        controller.enqueue(encoder.encode(chunk));
      } catch {
        open = false;
      }
    },
    close() {
      if (!open) return;
      open = false;
      try {
        controller.close();
      } catch {
        // Already closed by the client.
      }
    },
  };
}
