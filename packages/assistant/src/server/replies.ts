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

const replyRequest = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  text: z.string().refine((text) => text.trim() !== ""),
  app: z.string().refine((slug) => findApp(slug) !== undefined),
  location: z.string().min(1).max(2048),
  pageTitle: z.string().max(512),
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
}: RepliesOptions) {
  const { dailyLimit, conversationCap } = { ...defaultLimits, ...limits };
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
    } else {
      conversation = {
        id: newId(),
        userSub,
        title: [...parsed.text.trim()].slice(0, titleLength).join(""),
        created,
        updated: created,
      };
      await store.createConversation(conversation);
    }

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
    await store.addMessage(conversation.id, message);
    if (parsed.conversationId) {
      await store.touchConversation(userSub, conversation.id, created);
    }

    const stream = replyStream();
    void reply({
      conversation,
      turns: [...history, message].map(turnOf),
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
    turns,
    send,
  }: {
    conversation: Conversation;
    turns: Turn[];
    send: (chunk: string) => void;
  }): Promise<void> {
    send(
      encodeReplyEvent({
        type: "conversation",
        id: conversation.id,
        title: conversation.title,
      }),
    );
    const ping = setInterval(() => send(keepAlive), pingEvery);
    let text = "";
    let usage: Usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
    let endReason: EndReason = "complete";
    try {
      const events = model.stream({
        system: systemPrompt,
        turns,
        signal: new AbortController().signal,
      });
      for await (const event of events) {
        if (event.type === "text") {
          text += event.text;
          send(encodeReplyEvent(event satisfies ReplyEvent));
        } else {
          usage = event.usage;
        }
      }
    } catch (error) {
      console.error("The Assistant's model failed:", error);
      endReason = "failed";
    } finally {
      clearInterval(ping);
    }

    const created = now().toISOString();
    try {
      await store.addMessage(conversation.id, {
        id: newId(),
        role: "assistant",
        text,
        created,
        modelId: model.id,
        usage,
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
    send(encodeReplyEvent({ type: "end", reason: endReason }));
  }

  /**
   * Adds a reply's actual usage, priced by its model, to the User's Daily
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

/** A User message as the model sees it: after its context line. */
function turnOf(message: Message): Turn {
  return message.role === "user"
    ? { role: "user", text: `${contextLine(message)}\n${message.text}` }
    : { role: "assistant", text: message.text };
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
