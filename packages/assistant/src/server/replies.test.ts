import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { defaultLimits } from "./limits.ts";
import { systemPrompt } from "./prompt.ts";
import { repliesAction } from "./replies.ts";
import { stopAction } from "./stop.ts";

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
    limits: defaultLimits,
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
        timeZone: "UTC",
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
        lastCallInput: expect.any(Number),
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
        text: '[Sun 20 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nWhat can I do here?',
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
      {
        role: "user",
        text: '[Sun 20 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nOne',
      },
      { role: "assistant", text: "Sure." },
      {
        role: "user",
        text: '[Sun 20 Dec 2026. In Account at /account/accounts, "Accounts"]\nTwo',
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

  it("refuses as missing a Conversation deleted after it was found, saving nothing into it", async () => {
    const model = fakeModel();
    const action = repliesAction({
      store,
      model,
      now: () => now,
      shellUrl,
      limits: defaultLimits,
    });
    const [first] = await eventsOf(
      await action({
        request: post({ text: "Mine", ...fromWorker }),
        context: signedIn(),
      }),
    );
    const conversationId = (first as { id: string }).id;
    // The delete lands between the reply finding the Conversation and
    // saving the User's message to it.
    const racing = repliesAction({
      store: {
        ...store,
        async startReply(...args) {
          const started = await store.startReply(...args);
          await store.deleteConversation(bob.id, conversationId);
          return started;
        },
      },
      model,
      now: () => now,
      shellUrl,
      limits: defaultLimits,
    });

    const response = await racing({
      request: post({ conversationId, text: "Still there?", ...fromWorker }),
      context: signedIn(),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
    expect(model.requests).toHaveLength(1);
    expect(await store.messages(conversationId)).toEqual([]);
    const next = await action({
      request: post({ text: "A new one", ...fromWorker }),
      context: signedIn(),
    });
    expect(next.status).toBe(200);
    await eventsOf(next);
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
      expect(await store.replying(bob.id, now)).toBeUndefined();
    });
  });

  it("refuses a second send while the User's reply is in flight, from any tab", async () => {
    const model = fakeModel({ reply: "First." });
    model.hold();
    const { action } = setUp({ model });
    const first = await action({
      request: post({ text: "One", ...fromWorker }),
      context: signedIn(),
    });

    const second = await action({
      request: post({ text: "Two", ...fromWorker }),
      context: signedIn(),
    });

    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: "replying" });
    expect(model.requests).toHaveLength(1);

    model.release();
    await eventsOf(first);
  });

  it("lets the User send again once their reply has ended", async () => {
    const { action, model } = setUp({ model: fakeModel({ reply: "Ok." }) });

    await eventsOf(
      await action({
        request: post({ text: "One", ...fromWorker }),
        context: signedIn(),
      }),
    );
    const events = await eventsOf(
      await action({
        request: post({ text: "Two", ...fromWorker }),
        context: signedIn(),
      }),
    );

    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });
    expect(model.requests).toHaveLength(2);
  });
});

describe("how a reply ends", () => {
  /** The reply route and Stop, checking for Stop every 20 ms. */
  function setUpEnding({
    model = fakeModel(),
    timeoutMs,
    clock = () => now,
  }: {
    model?: ReturnType<typeof fakeModel>;
    timeoutMs?: number;
    clock?: () => Date;
  } = {}) {
    const options = {
      store,
      model,
      now: clock,
      shellUrl,
      stopCheckEveryMs: 20,
      timeoutMs,
      limits: defaultLimits,
    };
    return {
      replies: repliesAction(options),
      stop: stopAction(options),
      model,
    };
  }

  const stopRequest = (origin = shellUrl) =>
    new Request(`${shellUrl}/assistant/replies/stop`, {
      method: "POST",
      headers: { Origin: origin },
    });

  /** A reply's events to its end, calling `then` once `until` holds. */
  async function readUntil(
    response: Response,
    until: (events: ReplyEvent[]) => boolean,
    then: () => Promise<unknown> | void,
  ): Promise<ReplyEvent[]> {
    const events: ReplyEvent[] = [];
    let called = false;
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
      if (!called && until(events)) {
        called = true;
        await then();
      }
    }
    return events;
  }

  const idOf = (events: ReplyEvent[]) => (events[0] as { id: string }).id;

  it("ends at the User's Stop within about a second, saving the text so far as stopped", async () => {
    const reply = "One two three four five six seven eight nine ten.";
    const model = fakeModel({ reply, delayMs: 30 });
    const { replies, stop } = setUpEnding({ model });

    const response = await replies({
      request: post({ text: "Count", ...fromWorker }),
      context: signedIn(),
    });
    let stoppedAt = 0;
    const events = await readUntil(
      response,
      (events) => textOf(events).length > 0,
      async () => {
        // Held mid-reply, so a slow runner can't finish it before the Stop.
        model.hold();
        const stopped = await stop({
          request: stopRequest(),
          context: signedIn(),
        });
        expect(stopped.status).toBe(204);
        stoppedAt = Date.now();
      },
    );

    expect(Date.now() - stoppedAt).toBeLessThan(1000);
    expect(events.at(-1)).toEqual({ type: "end", reason: "stopped" });
    const text = textOf(events);
    expect(text).not.toBe("");
    expect(text).not.toBe(reply);
    expect((await store.messages(idOf(events))).at(-1)).toMatchObject({
      role: "assistant",
      text,
      endReason: "stopped",
    });
  });

  it("ends a held reply at Stop, before its first words, saving it empty", async () => {
    const model = fakeModel();
    model.hold();
    const { replies, stop } = setUpEnding({ model });

    const response = await replies({
      request: post({ text: "Hello", ...fromWorker }),
      context: signedIn(),
    });
    const events = await readUntil(
      response,
      (events) => events.length === 1,
      () => stop({ request: stopRequest(), context: signedIn() }),
    );
    model.release();

    expect(events.at(-1)).toEqual({ type: "end", reason: "stopped" });
    expect((await store.messages(idOf(events))).at(-1)).toMatchObject({
      role: "assistant",
      text: "",
      endReason: "stopped",
    });
  });

  it("stops only the User's own reply", async () => {
    const model = fakeModel({ reply: "Still going." });
    model.hold();
    const { replies, stop } = setUpEnding({ model });

    const response = await replies({
      request: post({ text: "Hello", ...fromWorker }),
      context: signedIn(),
    });
    const events = await readUntil(
      response,
      (events) => events.length === 1,
      async () => {
        await stop({ request: stopRequest(), context: signedIn(alice) });
        await new Promise((resolve) => setTimeout(resolve, 100));
        model.release();
      },
    );

    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });
  });

  it("refuses a Stop from another origin", async () => {
    const { stop } = setUpEnding();

    const response = await stop({
      request: stopRequest("https://evil.example"),
      context: signedIn(),
    });

    expect(response.status).toBe(403);
  });

  it("saves a model failure as failed, with the text that arrived", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = fakeModel({ reply: "Part of a reply." });
    model.fail(2);
    const { replies } = setUpEnding({ model });

    const events = await eventsOf(
      await replies({
        request: post({ text: "Hello", ...fromWorker }),
        context: signedIn(),
      }),
    );

    expect(textOf(events)).toBe("Part of ");
    expect(events.at(-1)).toEqual({ type: "end", reason: "failed" });
    expect((await store.messages(idOf(events))).at(-1)).toMatchObject({
      role: "assistant",
      text: "Part of ",
      endReason: "failed",
    });
    expect(error).toHaveBeenCalledWith(
      "The Assistant's model failed:",
      new Error("The fake model failed"),
    );
  });

  it("cuts a reply off at 90% of the timeout, saving the text so far as timed out", async () => {
    const { replies } = setUpEnding({
      model: fakeModel({ reply: "Slowly, slowly, slowly.", delayMs: 300 }),
      timeoutMs: 500,
    });

    const events = await eventsOf(
      await replies({
        request: post({ text: "Hello", ...fromWorker }),
        context: signedIn(),
      }),
    );

    expect(textOf(events)).toBe("Slowly, ");
    expect(events.at(-1)).toEqual({ type: "end", reason: "timed out" });
    expect((await store.messages(idOf(events))).at(-1)).toMatchObject({
      role: "assistant",
      text: "Slowly, ",
      endReason: "timed out",
    });
  });

  it("tries a failed reply again, replying to the same message without saving it again", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = fakeModel({ reply: "Part of a reply." });
    model.fail(2);
    const { replies } = setUpEnding({ model });
    const failed = await eventsOf(
      await replies({
        request: post({ text: "Hello", ...fromWorker }),
        context: signedIn(),
      }),
    );
    const conversationId = idOf(failed);

    const events = await eventsOf(
      await replies({
        request: post({
          conversationId,
          retry: true,
          ...fromWorker,
          text: "Hello",
        }),
        context: signedIn(),
      }),
    );

    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });
    expect(model.requests[1].turns).toEqual([
      {
        role: "user",
        text: '[Sun 20 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nHello',
      },
    ]);
    expect(
      (await store.messages(conversationId)).map((message) => [
        message.role,
        message.text,
      ]),
    ).toEqual([
      ["user", "Hello"],
      ["assistant", "Part of "],
      ["assistant", "Part of a reply."],
    ]);
    expect(error).toHaveBeenCalledWith(
      "The Assistant's model failed:",
      new Error("The fake model failed"),
    );
  });

  it("refuses to try again a Conversation whose last reply didn't fail", async () => {
    const { replies, model } = setUpEnding();
    const [first] = await eventsOf(
      await replies({
        request: post({ text: "Hello", ...fromWorker }),
        context: signedIn(),
      }),
    );

    const response = await replies({
      request: post({
        conversationId: (first as { id: string }).id,
        retry: true,
        text: "Hello",
        ...fromWorker,
      }),
      context: signedIn(),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid" });
    expect(model.requests).toHaveLength(1);
  });

  it("leaves failed replies, and empty ones, out of what the model is given next", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = fakeModel({ reply: "Part of a reply." });
    model.fail(0);
    const { replies } = setUpEnding({ model });
    const failed = await eventsOf(
      await replies({
        request: post({ text: "One", ...fromWorker }),
        context: signedIn(),
      }),
    );

    await eventsOf(
      await replies({
        request: post({
          conversationId: idOf(failed),
          text: "Two",
          ...fromWorker,
        }),
        context: signedIn(),
      }),
    );

    expect(model.requests[1].turns).toEqual([
      {
        role: "user",
        text:
          '[Sun 20 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nOne\n\n' +
          '[Sun 20 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]\nTwo',
      },
    ]);
    expect(error).toHaveBeenCalledWith(
      "The Assistant's model failed:",
      new Error("The fake model failed"),
    );
  });

  describe("a reply that ends before its usage arrives", () => {
    /** A User of the test's own, so nothing else has spent against them. */
    const aUser = () => ({
      id: `auth0|${crypto.randomUUID()}`,
      name: "Carol",
      email: "carol@example.com",
    });
    const today = now.toISOString().slice(0, 10);

    it("counts a stopped reply's estimated use toward the Daily limit and the Conversation cap", async () => {
      const carol = aUser();
      const model = fakeModel();
      model.hold();
      const replies = repliesAction({
        store,
        model,
        now: () => now,
        shellUrl,
        stopCheckEveryMs: 20,
        limits: { dailyLimit: 1, conversationCap: 100 },
      });
      const stop = stopAction({ store, now: () => now, shellUrl });

      const events = await readUntil(
        await replies({
          request: post({ text: "Hello", ...fromWorker }),
          context: signedIn(carol),
        }),
        (events) => events.length === 1,
        () => stop({ request: stopRequest(), context: signedIn(carol) }),
      );
      model.release();

      expect(events.at(-1)).toEqual({ type: "end", reason: "stopped" });
      expect(await store.dailySpend(carol.id, today)).toBeGreaterThan(0);
      const next = await replies({
        request: post({
          conversationId: idOf(events),
          text: "And another thing",
          ...fromWorker,
        }),
        context: signedIn(carol),
      });
      expect(next.status).toBe(409);
      expect(await next.json()).toEqual({ error: "conversation-full" });
    });

    it("estimates a failed reply's use from the last known input count and the new text, at about 4 characters a token", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const carol = aUser();
      const model = fakeModel({
        reply: "Sure.",
        usage: { input: 1000, output: 2, cacheWrite: 0, cacheRead: 0 },
      });
      const replies = repliesAction({
        store,
        model,
        now: () => now,
        shellUrl,
        limits: { ...defaultLimits, dailyLimit: 1 },
      });
      const first = await eventsOf(
        await replies({
          request: post({ text: "Hello", ...fromWorker }),
          context: signedIn(carol),
        }),
      );
      model.fail(1);

      const events = await eventsOf(
        await replies({
          request: post({
            conversationId: idOf(first),
            text: "x".repeat(400),
            ...fromWorker,
          }),
          context: signedIn(carol),
        }),
      );

      expect(events.at(-1)).toEqual({ type: "end", reason: "failed" });
      // 1,000 tokens in last time, then "Sure.", the context line and 400
      // characters: 463 characters, or 116 tokens.
      expect((await store.messages(idOf(first))).at(-1)).toMatchObject({
        role: "assistant",
        text: "Sure.",
        endReason: "failed",
        usage: { input: 1116, output: 2, cacheWrite: 0, cacheRead: 0 },
        usageEstimated: true,
      });
      expect(error).toHaveBeenCalledWith(
        "The Assistant's model failed:",
        new Error("The fake model failed"),
      );
    });
  });

  it("lets the User send again once a reply's marker has expired, as when the server died mid-reply", async () => {
    let clock = now;
    const model = fakeModel({ reply: "Hi." });
    model.hold();
    const { replies } = setUpEnding({
      model,
      clock: () => clock,
      timeoutMs: 120_000,
    });
    const orphaned = await replies({
      request: post({ text: "One", ...fromWorker }),
      context: signedIn(),
    });

    clock = new Date(now.getTime() + 120_000);
    const response = await replies({
      request: post({ text: "Two", ...fromWorker }),
      context: signedIn(),
    });

    expect(response.status).toBe(200);
    model.release();
    await eventsOf(response);
    await eventsOf(orphaned);
  });
});
