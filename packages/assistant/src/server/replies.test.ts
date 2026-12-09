import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { systemPrompt } from "./prompt.ts";
import { repliesAction } from "./replies.ts";

const { store, ready } = localTable();
beforeAll(() => ready);

afterEach(() => {
  vi.useRealTimers();
});

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const shellUrl = "https://poc.example";
const now = new Date("2026-12-20T10:00:00.000Z");

/** The context the auth middleware leaves for `user`, impersonated by `impersonator`. */
function signedIn(user = bob, impersonator?: typeof alice) {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, user);
  context.set(impersonationContext, {
    offered: false,
    ...(impersonator && { impersonator }),
  });
  return context;
}

const fromWorker = {
  app: "worker",
  location: "/jobs/42",
  pageTitle: "Job 42",
};

function post(body: unknown, origin = shellUrl) {
  return new Request(`${shellUrl}/assistant/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
}

function setUp({
  model = fakeModel(),
  pingEveryMs,
}: { model?: ReturnType<typeof fakeModel>; pingEveryMs?: number } = {}) {
  const action = repliesAction({
    store,
    model,
    now: () => now,
    shellUrl,
    pingEveryMs,
  });
  return { action, model };
}

/** Every event in a reply's stream, to its end. */
async function eventsOf(response: Response): Promise<ReplyEvent[]> {
  const events: ReplyEvent[] = [];
  for await (const event of parseReplyEvents(response.body!)) {
    events.push(event);
  }
  return events;
}

/** The reply's text, from its `text` events. */
const textOf = (events: ReplyEvent[]) =>
  events
    .flatMap((event) => (event.type === "text" ? [event.text] : []))
    .join("");

describe("POST /assistant/replies", () => {
  it("streams the reply and saves both messages to a new Conversation owned by the Session's User", async () => {
    const { action } = setUp({
      model: fakeModel({ reply: "Hello there, Bob." }),
    });

    const response = await action({
      request: post({ text: "How do I add a Worker?", ...fromWorker }),
      context: signedIn(),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/event-stream");
    const events = await eventsOf(response);
    const [first] = events;
    expect(first).toEqual({
      type: "conversation",
      id: expect.any(String),
      title: "How do I add a Worker?",
    });
    expect(textOf(events)).toBe("Hello there, Bob.");
    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });

    const id = (first as { id: string }).id;
    expect(await store.findConversation(bob.id, id)).toEqual({
      id,
      userSub: bob.id,
      title: "How do I add a Worker?",
      created: now.toISOString(),
      updated: now.toISOString(),
    });
    expect(await store.findConversation(alice.id, id)).toBeUndefined();
    expect(await store.messages(id)).toEqual([
      {
        id: expect.any(String),
        role: "user",
        text: "How do I add a Worker?",
        created: now.toISOString(),
        ...fromWorker,
      },
      {
        id: expect.any(String),
        role: "assistant",
        text: "Hello there, Bob.",
        created: now.toISOString(),
        modelId: "fake",
        usage: {
          input: expect.any(Number),
          output: 5,
          cacheWrite: 0,
          cacheRead: 0,
        },
        endReason: "complete",
      },
    ]);
  });

  it("titles a new Conversation by its first message, cut to 48 characters", async () => {
    const { action } = setUp();
    const text =
      "Can you help me write a friendly note to an Account about their renewal?";

    const [first] = await eventsOf(
      await action({
        request: post({ text, ...fromWorker }),
        context: signedIn(),
      }),
    );

    expect(first).toMatchObject({
      title: "Can you help me write a friendly note to an Acco",
    });
  });

  it("saves the User's message, with where it was sent from, before calling the model", async () => {
    const model = fakeModel();
    model.hold();
    const { action } = setUp({ model });

    const response = await action({
      request: post({ text: "What's this page?", ...fromWorker }),
      context: signedIn(),
    });
    const reader = parseReplyEvents(response.body!);
    const { value: first } = await reader.next();
    const id = (first as { id: string }).id;

    expect(await store.messages(id)).toEqual([
      expect.objectContaining({
        role: "user",
        text: "What's this page?",
        ...fromWorker,
      }),
    ]);

    model.release();
    for await (const event of reader) void event;
  });

  it("keeps an Impersonation's messages in the Impersonated User's Conversation, recording the Impersonator", async () => {
    const { action } = setUp();

    const [first] = await eventsOf(
      await action({
        request: post({ text: "Hello", ...fromWorker }),
        context: signedIn(bob, alice),
      }),
    );
    const id = (first as { id: string }).id;

    expect(await store.findConversation(bob.id, id)).toBeDefined();
    expect(await store.findConversation(alice.id, id)).toBeUndefined();
    const [message] = await store.messages(id);
    expect(message).toMatchObject({ role: "user", impersonatorSub: alice.id });
  });

  it("gives the model the fixed system prompt and the User's turn after its context line", async () => {
    const { action, model } = setUp();

    await eventsOf(
      await action({
        request: post({ text: "What can I do here?", ...fromWorker }),
        context: signedIn(bob, alice),
      }),
    );

    const [request] = model.requests;
    expect(request.system).toBe(systemPrompt);
    expect(request.turns).toEqual([
      {
        role: "user",
        text: '[In Worker at /worker/jobs/42, "Job 42"]\nWhat can I do here?',
      },
    ]);
  });

  it("carries on the User's own Conversation, sending its history", async () => {
    const { action, model } = setUp({ model: fakeModel({ reply: "Sure." }) });
    const [first] = await eventsOf(
      await action({
        request: post({ text: "One", ...fromWorker }),
        context: signedIn(),
      }),
    );
    const conversationId = (first as { id: string }).id;

    const events = await eventsOf(
      await action({
        request: post({
          conversationId,
          text: "Two",
          app: "account",
          location: "/accounts",
          pageTitle: "Accounts",
        }),
        context: signedIn(),
      }),
    );

    expect(events[0]).toEqual({
      type: "conversation",
      id: conversationId,
      title: "One",
    });
    expect(model.requests[1].turns).toEqual([
      { role: "user", text: '[In Worker at /worker/jobs/42, "Job 42"]\nOne' },
      { role: "assistant", text: "Sure." },
      {
        role: "user",
        text: '[In Account at /account/accounts, "Accounts"]\nTwo',
      },
    ]);
    expect(await store.messages(conversationId)).toHaveLength(4);
  });

  it("refuses another User's Conversation as missing", async () => {
    const { action, model } = setUp();
    const [first] = await eventsOf(
      await action({
        request: post({ text: "Mine", ...fromWorker }),
        context: signedIn(),
      }),
    );

    const response = await action({
      request: post({
        conversationId: (first as { id: string }).id,
        text: "Theirs?",
        ...fromWorker,
      }),
      context: signedIn(alice),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
    expect(model.requests).toHaveLength(1);
  });

  it("refuses a message over 8,000 characters without calling the model", async () => {
    const { action, model } = setUp();

    const response = await action({
      request: post({ text: "a".repeat(8001), ...fromWorker }),
      context: signedIn(),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "message-too-long" });
    expect(model.requests).toHaveLength(0);
  });

  it("refuses a malformed request", async () => {
    const { action } = setUp();

    const response = await action({
      request: post({ text: "", ...fromWorker }),
      context: signedIn(),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid" });
  });

  it("refuses a request from another origin", async () => {
    const { action, model } = setUp();

    const response = await action({
      request: post({ text: "Hello", ...fromWorker }, "https://evil.example"),
      context: signedIn(),
    });

    expect(response.status).toBe(403);
    expect(model.requests).toHaveLength(0);
  });

  it("sends a keep-alive every 15 s while it waits", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const model = fakeModel({ reply: "Done." });
    model.hold();
    const { action } = setUp({ model });

    const response = await action({
      request: post({ text: "Hello", ...fromWorker }),
      context: signedIn(),
    });
    const reader = response
      .body!.pipeThrough(new TextDecoderStream())
      .getReader();
    let received = (await reader.read()).value ?? "";
    expect(received).toContain("event: conversation");

    vi.advanceTimersByTime(14_999);
    vi.advanceTimersByTime(1);
    received = (await reader.read()).value ?? "";
    expect(received).toBe(": ping\n\n");
    vi.advanceTimersByTime(15_000);
    received = (await reader.read()).value ?? "";
    expect(received).toBe(": ping\n\n");

    model.release();
    let rest = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += value;
    }
    expect(rest).toContain('event: end\ndata: {"reason":"complete"}');
  });

  it("finishes and saves the whole reply when the client disconnects", async () => {
    const model = fakeModel({ reply: "A reply nobody waits for." });
    model.hold();
    const { action } = setUp({ model });

    const response = await action({
      request: post({ text: "Hello", ...fromWorker }),
      context: signedIn(),
    });
    const reader = response.body!.getReader();
    const { value } = await reader.read();
    const id = /"id":"([^"]+)"/.exec(new TextDecoder().decode(value))![1];
    await reader.cancel();
    model.release();

    await vi.waitFor(async () => {
      expect((await store.messages(id)).at(-1)).toMatchObject({
        role: "assistant",
        text: "A reply nobody waits for.",
        endReason: "complete",
      });
    });
  });
});
