import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import type { ConversationList } from "../index.ts";
import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationsLoader } from "./conversations.ts";
import type { Usage } from "./store.ts";
import { repliesAction } from "./replies.ts";

const { store, ready } = localTable();
beforeAll(() => ready);

const shellUrl = "https://poc.example";

/** A test's own User, so each test starts with nothing spent. */
function aUser() {
  const id = `auth0|${crypto.randomUUID()}`;
  return { id, name: "Bob", email: "bob@example.com" };
}
type User = ReturnType<typeof aUser>;

function signedIn(user: User, impersonator?: User) {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, user);
  context.set(impersonationContext, {
    offered: false,
    ...(impersonator && { impersonator }),
  });
  return context;
}

const fromWorker = { app: "worker", location: "/jobs/42", pageTitle: "Job 42" };

function post(body: unknown) {
  return new Request(`${shellUrl}/assistant/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: shellUrl },
    body: JSON.stringify(body),
  });
}

/**
 * Haiku's rates, per million tokens: $0.11 in, $0.55 out, $0.1375 to write
 * the cache and $0.011 to read it. The fake is priced as Haiku.
 */
const tokens = (usage: Partial<Usage>): Usage => ({
  input: 0,
  output: 0,
  cacheWrite: 0,
  cacheRead: 0,
  ...usage,
});

/**
 * The routes on a clock the test moves, with a Daily limit of $0.011 and a
 * Conversation cap of 1,000 tokens unless told otherwise, and a fake that
 * reports `usage` for every reply.
 */
function setUp({
  usage = tokens({}),
  dailyLimit = 0.011,
  conversationCap = 1000,
}: { usage?: Usage; dailyLimit?: number; conversationCap?: number } = {}) {
  const clock = { now: new Date("2026-12-20T10:00:00.000Z") };
  const model = fakeModel({ reply: "Sure.", usage });
  const options = {
    store,
    now: () => clock.now,
    limits: { dailyLimit, conversationCap },
  };
  const replies = repliesAction({ ...options, model, shellUrl });
  const list = conversationsLoader(options);
  return {
    clock,
    model,
    /** Sends `text` as `user`, carrying on `conversationId` if given. */
    async send(
      user: User,
      text = "Hello",
      conversationId?: string,
      impersonator?: User,
    ) {
      const response = await replies({
        request: post({ text, conversationId, ...fromWorker }),
        context: signedIn(user, impersonator),
      });
      if (!response.ok) return { response, events: [] as ReplyEvent[] };
      const events: ReplyEvent[] = [];
      for await (const event of parseReplyEvents(response.body!)) {
        events.push(event);
      }
      return { response, events };
    },
    /** The Daily limit, as `GET /assistant/conversations` gives `user` it. */
    async dailyLimit(user: User) {
      const response = await list({
        request: new Request(`${shellUrl}/assistant/conversations`),
        context: signedIn(user),
        params: {},
      });
      return ((await response.json()) as ConversationList).dailyLimit;
    },
  };
}

const idOf = (events: ReplyEvent[]) => {
  const [first] = events;
  if (first?.type !== "conversation") throw new Error("No Conversation");
  return first.id;
};

describe("the Daily limit", () => {
  it("refuses a send once it's spent, without calling the model", async () => {
    // 100,000 tokens in at $0.11 per million is $0.011: the whole limit.
    const { send, model } = setUp({ usage: tokens({ input: 100_000 }) });
    const bob = aUser();

    const first = await send(bob);
    expect(first.events.at(-1)).toEqual({ type: "end", reason: "complete" });

    const { response } = await send(bob);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "daily-limit" });
    expect(model.requests).toHaveLength(1);
  });

  it("counts every kind of token, priced by the reply's model", async () => {
    // $0.0011 in, $0.0055 out, $0.001375 cache writes and $0.00011 cache
    // reads: $0.008085, or 73.5% of $0.011.
    const { send, dailyLimit } = setUp({
      usage: tokens({
        input: 10_000,
        output: 10_000,
        cacheWrite: 10_000,
        cacheRead: 10_000,
      }),
    });
    const bob = aUser();

    await send(bob);

    expect(await dailyLimit(bob)).toEqual({
      percentUsed: 73,
      resetsAt: "2026-12-21T00:00:00.000Z",
    });
  });

  it("lets a User go over by the reply already sent, which is never cut off", async () => {
    // $0.0099 spent, then a reply of $0.0099 more: over the $0.011 limit.
    const { send, dailyLimit } = setUp({ usage: tokens({ input: 90_000 }) });
    const bob = aUser();

    await send(bob);
    const second = await send(bob);

    expect(second.events.at(-1)).toEqual({ type: "end", reason: "complete" });
    expect(await store.messages(idOf(second.events))).toHaveLength(2);
    expect((await dailyLimit(bob)).percentUsed).toBe(100);
    expect((await send(bob)).response.status).toBe(429);
  });

  it("starts afresh at midnight UTC", async () => {
    const { send, clock, dailyLimit } = setUp({
      usage: tokens({ input: 100_000 }),
    });
    const bob = aUser();
    clock.now = new Date("2026-12-20T23:59:59.000Z");
    await send(bob);
    expect((await send(bob)).response.status).toBe(429);

    clock.now = new Date("2026-12-21T00:00:00.000Z");

    expect(await dailyLimit(bob)).toEqual({
      percentUsed: 0,
      resetsAt: "2026-12-22T00:00:00.000Z",
    });
    expect((await send(bob)).response.status).toBe(200);
  });

  it("is each User's own", async () => {
    const { send } = setUp({ usage: tokens({ input: 100_000 }) });
    const bob = aUser();
    const alice = aUser();

    await send(bob);

    expect((await send(alice)).response.status).toBe(200);
  });

  it("counts an Impersonator's use against the Impersonated User's", async () => {
    const { send, dailyLimit } = setUp({ usage: tokens({ input: 50_000 }) });
    const bob = aUser();
    const alice = aUser();

    await send(bob, "Hello", undefined, alice);

    expect((await dailyLimit(bob)).percentUsed).toBe(50);
    expect((await dailyLimit(alice)).percentUsed).toBe(0);
  });

  it("shows the percentage used rounded down, never money", async () => {
    const { send, dailyLimit } = setUp({ usage: tokens({ input: 99_999 }) });
    const bob = aUser();

    expect(await dailyLimit(bob)).toEqual({
      percentUsed: 0,
      resetsAt: "2026-12-21T00:00:00.000Z",
    });
    await send(bob);

    expect(await dailyLimit(bob)).toEqual({
      percentUsed: 99,
      resetsAt: "2026-12-21T00:00:00.000Z",
    });
  });
});

describe("the Conversation cap", () => {
  it("refuses a send to a Conversation whose last reply used the cap's input tokens or more", async () => {
    const { send, model } = setUp({
      usage: tokens({ input: 400, cacheWrite: 100, cacheRead: 500 }),
      dailyLimit: 1,
    });
    const bob = aUser();
    const first = await send(bob);
    const id = idOf(first.events);

    const { response } = await send(bob, "And another thing", id);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "conversation-full" });
    expect(model.requests).toHaveLength(1);
    expect(await store.messages(id)).toHaveLength(2);
  });

  it("carries on a Conversation whose last reply used fewer", async () => {
    const { send } = setUp({ usage: tokens({ input: 999 }), dailyLimit: 1 });
    const bob = aUser();
    const id = idOf((await send(bob)).events);

    const { response } = await send(bob, "And another thing", id);

    expect(response.status).toBe(200);
  });

  it("still lets the User start a new Conversation", async () => {
    const { send } = setUp({ usage: tokens({ input: 1000 }), dailyLimit: 1 });
    const bob = aUser();
    await send(bob);

    expect((await send(bob)).response.status).toBe(200);
  });
});
