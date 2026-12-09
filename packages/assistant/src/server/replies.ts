import { getImpersonation, getUser } from "@poc/auth/react-router.server";
import { findApp } from "@poc/chrome/apps";
import type { RouterContextProvider } from "react-router";
import { monotonicFactory } from "ulid";
import { z } from "zod";

import {
  messageLimit,
  type Refusal,
  type RefusalError,
  titleLength,
} from "../index.ts";
import {
  type EndReason,
  encodeReplyEvent,
  keepAlive,
  type ReplyEvent,
} from "../sse.ts";
import type { Model, Turn } from "./model.ts";
import {
  costOf,
  dayOf,
  defaultLimits,
  inputTokensOf,
  type Limits,
  resetOf,
} from "./limits.ts";
import { fromShell } from "./origin.ts";
import { contextLine, systemPrompt } from "./prompt.ts";
import type {
  Conversation,
  ConversationStore,
  Message,
  Usage,
} from "./store.ts";

/** How often a keep-alive goes down the stream, in ms. */
export const pingEveryMs = 15_000;

/** The Shell's timeout, in ms, unless it's given another. */
export const shellTimeoutMs = 120_000;

/** How often a reply checks whether it's been stopped, in ms. */
export const stopCheckEveryMs = 1_000;

const replyRequest = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  text: z.string().refine((text) => text.trim() !== ""),
  app: z.string().refine((slug) => findApp(slug) !== undefined),
  location: z.string().min(1).max(2048),
  pageTitle: z.string().max(512),
  /**
   * Tries the Conversation's failed or timed-out last reply again: the
   * User's message, `text`, isn't saved again.
   */
  retry: z.literal(true).optional(),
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
  /** The stage's limits, `defaultLimits` where unset. */
  limits?: Partial<Limits>;
  /**
   * The Shell's server timeout, in ms, from infra (`ASSISTANT_TIMEOUT_MS`):
   * 120 s by default. A reply is cut off as
   * `timed out` at 90% of it, leaving time to save it before the server
   * gives up, and the in-flight marker expires at it.
   */
  timeoutMs?: number;
  /** How often a reply checks whether it's been stopped, in ms: every 1 s. */
  stopCheckEveryMs?: number;
}

type ActionArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
};

/**
 * `POST /assistant/replies`'s action: saves the User's message to their
 * Conversation (a new one without `conversationId`), then streams the
 * model's reply as SSE (`../sse.ts`) and saves it once, when it ends.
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
}: RepliesOptions) {
  const { dailyLimit, conversationCap } = { ...defaultLimits, ...limits };
  const cutOffMs = timeoutMs * 0.9;
  const nextId = monotonicFactory();
  const newId = () => nextId(now().getTime());

  return async ({ request, context }: ActionArgs): Promise<Response> => {
    if (!fromShell(request, shellUrl)) {
      return new Response(null, { status: 403 });
    }
    const parsed = await parse(request);
    if (typeof parsed === "string") return refuse(parsed, 400);

    const userSub = getUser(context).id;
    const impersonatorSub = getImpersonation(context).impersonator?.id;
    const created = now().toISOString();

    const spent = await store.dailySpend(userSub, dayOf(now()));
    if (spent >= dailyLimit) return refuse("daily-limit", 429);

    let conversation: Conversation;
    let history: Message[] = [];
    if (parsed.conversationId) {
      const found = await store.findConversation(
        userSub,
        parsed.conversationId,
      );
      if (!found) return refuse("not-found", 404);
      conversation = found;
      history = await store.messages(found.id);
      const lastReply = history
        .filter((message) => message.role === "assistant")
        .at(-1);
      if (lastReply && inputTokensOf(lastReply.usage) >= conversationCap) {
        return refuse("conversation-full", 409);
      }
      if (parsed.retry && !canTryAgain(history)) return refuse("invalid", 400);
    } else if (parsed.retry) {
      return refuse("invalid", 400);
    } else {
      conversation = {
        id: newId(),
        userSub,
        title: [...parsed.text.trim()].slice(0, titleLength).join(""),
        created,
        updated: created,
      };
    }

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
    if (!started) return refuse("replying", 409);

    const message: Message = {
      id: newId(),
      role: "user",
      text: parsed.text,
      created,
      app: parsed.app,
      location: parsed.location,
      pageTitle: parsed.pageTitle,
      ...(impersonatorSub && { impersonatorSub }),
    };
    try {
      if (parsed.retry) {
        await store.touchConversation(userSub, conversation.id, created);
      } else if (parsed.conversationId) {
        await store.addMessage(conversation.id, message);
        await store.touchConversation(userSub, conversation.id, created);
      } else {
        await store.createConversation(conversation);
        await store.addMessage(conversation.id, message);
      }
    } catch (error) {
      await store.endReply(userSub, replyId);
      throw error;
    }

    const stream = replyStream();
    void reply({
      conversation,
      replyId,
      messages: parsed.retry ? history : [...history, message],
      send: stream.send,
    }).finally(stream.close);
    return new Response(stream.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  };

  /**
   * Runs the model to its end, sending each delta and a keep-alive every
   * `pingEvery` ms, then saves the reply and sends its end reason.
   */
  async function reply({
    conversation,
    replyId,
    messages,
    send,
  }: {
    conversation: Conversation;
    replyId: string;
    /** The Conversation the model replies to, ending with the User's turn. */
    messages: Message[];
    send: (chunk: string) => void;
  }): Promise<void> {
    const { userSub } = conversation;
    send(
      encodeReplyEvent({
        type: "conversation",
        id: conversation.id,
        title: conversation.title,
      }),
    );
    const ping = setInterval(() => send(keepAlive), pingEvery);

    // The reply ends early when the User stops it, or at the timeout.
    const ending = new AbortController();
    const end = (reason: EndReason) => {
      if (!ending.signal.aborted) ending.abort(reason);
    };
    const timeout = setTimeout(() => end("timed out"), cutOffMs);
    const stopCheck = setInterval(() => {
      store.replying(userSub, now()).then(
        (replying) => {
          if (replying?.replyId === replyId && replying.stop) end("stopped");
        },
        (error) =>
          console.error("The Assistant couldn't check for Stop:", error),
      );
    }, stopCheckEvery);

    let text = "";
    let usage: Usage | undefined;
    let endReason: EndReason = "complete";
    try {
      const events = model.stream({
        system: systemPrompt,
        turns: turnsOf(messages),
        signal: ending.signal,
      });
      for await (const event of untilAborted(events, ending.signal)) {
        if (event.type === "text") {
          text += event.text;
          send(encodeReplyEvent(event satisfies ReplyEvent));
        } else {
          usage = event.usage;
        }
      }
      if (ending.signal.aborted) endReason = ending.signal.reason;
    } catch (error) {
      // A model may throw when it's aborted: that's still a Stop or timeout.
      if (ending.signal.aborted) {
        endReason = ending.signal.reason;
      } else {
        console.error("The Assistant's model failed:", error);
        endReason = "failed";
      }
    } finally {
      clearInterval(ping);
      clearTimeout(timeout);
      clearInterval(stopCheck);
    }

    // Bedrock reports usage only at the end, so a reply cut short has none.
    const usageEstimated = usage === undefined;
    usage ??= estimatedUsage(messages, text);

    const created = now().toISOString();
    try {
      await store.addMessage(conversation.id, {
        id: newId(),
        role: "assistant",
        text,
        created,
        modelId: model.id,
        usage,
        ...(usageEstimated && { usageEstimated }),
        endReason,
      });
      await store.touchConversation(
        conversation.userSub,
        conversation.id,
        created,
      );
    } catch (error) {
      console.error("The Assistant's reply wasn't saved:", error);
      endReason = "failed";
    }
    await count(conversation.userSub, usage);
    try {
      await store.endReply(userSub, replyId);
    } catch (error) {
      // The marker expires by itself at the timeout.
      console.error("The Assistant's in-flight marker wasn't cleared:", error);
    }
    send(encodeReplyEvent({ type: "end", reason: endReason }));
  }

  /**
   * Adds a reply's usage (actual, or estimated if it ended early), priced by its model, to the User's Daily
   * limit, whatever its end reason. Counted after the reply, so a User can
   * go over by at most the one reply already running.
   */
  async function count(userSub: string, usage: Usage): Promise<void> {
    const at = now();
    const expiresAt = new Date(resetOf(at).getTime() + 24 * 60 * 60 * 1000);
    try {
      await store.addDailySpend(
        userSub,
        dayOf(at),
        costOf(model.id, usage),
        expiresAt,
      );
    } catch (error) {
      console.error("The Assistant's use wasn't counted:", error);
    }
  }
}

/**
 * `events`, until `signal` aborts: then it stops waiting for the next and
 * returns, even if the model is slow to honour the abort itself.
 */
async function* untilAborted<T>(
  events: AsyncIterable<T>,
  signal: AbortSignal,
): AsyncGenerator<T> {
  const iterator = events[Symbol.asyncIterator]();
  const aborted = new Promise<"aborted">((resolve) => {
    if (signal.aborted) resolve("aborted");
    signal.addEventListener("abort", () => resolve("aborted"), { once: true });
  });
  try {
    for (;;) {
      const next = await Promise.race([iterator.next(), aborted]);
      if (next === "aborted" || next.done) return;
      yield next.value;
    }
  } finally {
    // Not awaited: a model stuck mid-call would hold the reply up.
    void iterator.return?.()?.catch(() => {});
  }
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

function refuse(error: RefusalError, status: number): Response {
  return Response.json({ error } satisfies Refusal, { status });
}

/** Whether the Conversation's last reply failed or timed out. */
function canTryAgain(history: Message[]): boolean {
  const last = history.at(-1);
  return (
    last?.role === "assistant" &&
    (last.endReason === "failed" || last.endReason === "timed out")
  );
}

/**
 * A Conversation's messages as the model sees them: each User message after
 * its context line. A reply that failed or timed out is left out, as is an
 * empty one, so the User's messages either side of it join into one turn.
 */
function turnsOf(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    if (
      message.role === "assistant" &&
      (message.text === "" ||
        message.endReason === "failed" ||
        message.endReason === "timed out")
    ) {
      continue;
    }
    const text =
      message.role === "user"
        ? `${contextLine(message)}\n${message.text}`
        : message.text;
    const last = turns.at(-1);
    if (last?.role === message.role) last.text += `\n\n${text}`;
    else turns.push({ role: message.role, text });
  }
  return turns;
}

/** About how many tokens `characters` of text are: one per 4 characters. */
const tokensIn = (characters: number) => Math.ceil(characters / 4);

/** A message's length as the model sees it, its context line included. */
const lengthOf = (message: Message) =>
  message.role === "user"
    ? contextLine(message).length + 1 + message.text.length
    : message.text.length;

/**
 * A guess at the usage of a reply that ended before the model reported it
 * (Stopped, timed out or failed), so it still counts against the Daily
 * limit and the Conversation cap. Input is the last reply's input count,
 * plus the text since (that reply's own included), at about 4 characters a
 * token; with no reply before, it's the system prompt and every message.
 * Output is `text`, the same way. Nothing is put down to the cache.
 */
function estimatedUsage(messages: Message[], text: string): Usage {
  const last = messages.findLastIndex(
    (message) => message.role === "assistant",
  );
  const lastReply = messages[last];
  const known =
    lastReply?.role === "assistant" ? inputTokensOf(lastReply.usage) : 0;
  const since = last === -1 ? systemPrompt.length : 0;
  const characters = messages
    .slice(Math.max(last, 0))
    .reduce((total, message) => total + lengthOf(message), since);
  return {
    input: known + tokensIn(characters),
    output: tokensIn(text.length),
    cacheWrite: 0,
    cacheRead: 0,
  };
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
