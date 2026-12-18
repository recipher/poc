import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import type { ConversationDetail, ConversationList } from "../index.ts";
import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import {
  conversationAction,
  conversationLoader,
  conversationsLoader,
} from "./conversations.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const carol = { id: "auth0|carol", name: "Carol", email: "carol@example.com" };

const shellUrl = "https://poc.example";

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

/** A clock the test moves on, a minute at a time. */
let clock = new Date("2026-12-20T10:00:00.000Z");
/** When the clock's day's Daily limit resets. */
const tomorrow = "2026-12-21T00:00:00.000Z";
const tick = () => {
  clock = new Date(clock.getTime() + 60_000);
};

const model = fakeModel({ reply: "Sure." });
const replies = repliesAction({
  store,
  model,
  now: () => clock,
  shellUrl,
  limits: defaultLimits,
});
const list = conversationsLoader({
  store,
  now: () => clock,
  limits: defaultLimits,
});
const open = conversationLoader({
  store,
  now: () => clock,
  limits: defaultLimits,
});
const remove = conversationAction({ store, now: () => clock, shellUrl });

/** Sends `text` as `user`, to `conversationId` or a new Conversation; its id. */
async function send(
  text: string,
  {
    user = bob,
    conversationId,
  }: { user?: typeof bob; conversationId?: string } = {},
): Promise<string> {
  tick();
  const response = await replies({
    request: new Request(`${shellUrl}/assistant/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: shellUrl },
      body: JSON.stringify({ conversationId, text, ...fromWorker }),
    }),
    context: signedIn(user),
  });
  const events: ReplyEvent[] = [];
  for await (const event of parseReplyEvents(response.body!)) {
    events.push(event);
  }
  const [first] = events;
  if (first?.type !== "conversation") throw new Error("No Conversation");
  return first.id;
}

const get = (path: string) => new Request(`${shellUrl}${path}`);

async function listOf(user = bob, impersonator?: typeof alice) {
  const response = await list({
    request: get("/assistant/conversations"),
    context: signedIn(user, impersonator),
    params: {},
  });
  expect(response.status).toBe(200);
  return (await response.json()) as ConversationList;
}

describe("GET /assistant/conversations", () => {
  it("lists only the Session's User's Conversations, newest first, moving one carried on to the top", async () => {
    const first = await send("First", { user: carol });
    const second = await send("Second", { user: carol });
    const secondAt = clock.toISOString();
    await send("Not Carol's", { user: alice });

    expect(await listOf(carol)).toEqual({
      conversations: [
        { id: second, title: "Second", updated: secondAt },
        { id: first, title: "First", updated: expect.any(String) },
      ],
      dailyLimit: { percentUsed: expect.any(Number), resetsAt: tomorrow },
      deletable: true,
    });

    await send("Again", { user: carol, conversationId: first });

    expect(
      (await listOf(carol)).conversations.map(({ id, updated }) => ({
        id,
        updated,
      })),
    ).toEqual([
      { id: first, updated: clock.toISOString() },
      { id: second, updated: expect.any(String) },
    ]);
  });

  it("lists the Impersonated User's Conversations during an Impersonation", async () => {
    const id = await send("Bob's own");

    const { conversations, deletable } = await listOf(bob, alice);

    expect(conversations.map((conversation) => conversation.id)).toContain(id);
    // An Impersonator can't delete the User's Conversations.
    expect(deletable).toBe(false);
    expect(
      (await listOf(alice)).conversations.map(
        (conversation) => conversation.id,
      ),
    ).not.toContain(id);
  });

  it("lists nothing for a User with no Conversations", async () => {
    expect(
      await listOf({ id: "auth0|new", name: "New", email: "new@example.com" }),
    ).toEqual({
      conversations: [],
      dailyLimit: { percentUsed: 0, resetsAt: tomorrow },
      deletable: true,
    });
  });
  it("names the Conversation whose reply is in flight", async () => {
    const hank = { id: "auth0|hank", name: "Hank", email: "hank@example.com" };
    await send("Done already", { user: hank });
    const held = fakeModel({ reply: "Done." });
    held.hold();
    const holding = repliesAction({
      store,
      limits: defaultLimits,
      model: held,
      now: () => clock,
      shellUrl,
    });
    tick();
    const response = await holding({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({ text: "Hello", ...fromWorker }),
      }),
      context: signedIn(hank),
    });
    const events = parseReplyEvents(response.body!);
    const { value: first } = await events.next();
    if (first?.type !== "conversation") throw new Error("No Conversation");

    expect((await listOf(hank)).replyingId).toBe(first.id);

    held.release();
    for await (const event of events) void event;
    expect(await listOf(hank)).not.toHaveProperty("replyingId");
  });
});

describe("GET /assistant/conversations/:id", () => {
  async function openAs(id: string, user = bob, impersonator?: typeof alice) {
    return open({
      request: get(`/assistant/conversations/${id}`),
      context: signedIn(user, impersonator),
      params: { id },
    });
  }

  it("returns the User's Conversation with its messages, oldest first", async () => {
    const id = await send("How do I add a Worker?");
    await send("And remove one?", { conversationId: id });

    const response = await openAs(id);

    expect(response.status).toBe(200);
    expect((await response.json()) as ConversationDetail).toEqual({
      id,
      title: "How do I add a Worker?",
      links: [],
      messages: [
        {
          id: expect.any(String),
          role: "user",
          text: "How do I add a Worker?",
          created: expect.any(String),
          ...fromWorker,
        },
        {
          id: expect.any(String),
          role: "assistant",
          text: "Sure.",
          created: expect.any(String),
          endReason: "complete",
        },
        expect.objectContaining({ role: "user", text: "And remove one?" }),
        expect.objectContaining({ role: "assistant", text: "Sure." }),
      ],
      replying: false,
      full: false,
    });
  });

  it("says the Conversation is full once its last reply used the cap's input tokens", async () => {
    const id = await send("A question with a long system prompt before it");
    const capped = (conversationCap: number) =>
      conversationLoader({
        store,
        now: () => clock,
        limits: { ...defaultLimits, conversationCap },
      })({
        request: get(`/assistant/conversations/${id}`),
        context: signedIn(),
        params: { id },
      });

    expect(await (await capped(10)).json()).toMatchObject({ full: true });
    expect(await (await capped(1_000_000)).json()).toMatchObject({
      full: false,
    });
  });

  it("says whether a reply is in flight for the Conversation", async () => {
    const dave = { id: "auth0|dave", name: "Dave", email: "dave@example.com" };
    const held = fakeModel({ reply: "Done." });
    held.hold();
    const holding = repliesAction({
      store,
      limits: defaultLimits,
      model: held,
      now: () => clock,
      shellUrl,
    });
    tick();
    const response = await holding({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({ text: "Hello", ...fromWorker }),
      }),
      context: signedIn(dave),
    });
    const events = parseReplyEvents(response.body!);
    const { value: first } = await events.next();
    if (first?.type !== "conversation") throw new Error("No Conversation");
    const { id } = first;

    const during = await openAs(id, dave);
    expect(during.status).toBe(200);
    expect(await during.json()).toMatchObject({
      id,
      replying: true,
      messages: [{ role: "user", text: "Hello" }],
    });

    held.release();
    for await (const event of events) void event;
    const after = await openAs(id, dave);
    expect(await after.json()).toMatchObject({
      replying: false,
      messages: [
        { role: "user", text: "Hello" },
        { role: "assistant", text: "Done.", endReason: "complete" },
      ],
    });
  });

  it("returns the Impersonated User's Conversation without saying who the Impersonator is", async () => {
    tick();
    const response = await replies({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({ text: "Sent by Alice", ...fromWorker }),
      }),
      context: signedIn(bob, alice),
    });
    let id = "";
    for await (const event of parseReplyEvents(response.body!)) {
      if (event.type === "conversation") id = event.id;
    }

    const opened = await openAs(id, bob, alice);

    expect(opened.status).toBe(200);
    const [message] = ((await opened.json()) as ConversationDetail).messages;
    expect(message).not.toHaveProperty("impersonatorSub");
  });

  it("returns 404 for another User's Conversation", async () => {
    const id = await send("Bob's secret");

    const response = await openAs(id, alice);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
  });

  it("returns 404 for a Conversation that doesn't exist", async () => {
    const response = await openAs("01JZZZZZZZZZZZZZZZZZZZZZZZ");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
  });
});

describe("DELETE /assistant/conversations/:id", () => {
  function deleteAs(
    id: string,
    user = bob,
    {
      impersonator,
      origin = shellUrl,
    }: { impersonator?: typeof alice; origin?: string } = {},
  ) {
    return remove({
      request: new Request(`${shellUrl}/assistant/conversations/${id}`, {
        method: "DELETE",
        headers: { Origin: origin },
      }),
      context: signedIn(user, impersonator),
      params: { id },
    });
  }

  async function openAs(id: string, user = bob) {
    return open({
      request: get(`/assistant/conversations/${id}`),
      context: signedIn(user),
      params: { id },
    });
  }

  it("deletes the Conversation and every message, so it no longer lists or opens", async () => {
    const erin = { id: "auth0|erin", name: "Erin", email: "erin@example.com" };
    const id = await send("Forget this", { user: erin });
    await send("And this", { user: erin, conversationId: id });
    const kept = await send("Keep this", { user: erin });

    const response = await deleteAs(id, erin);

    expect(response.status).toBe(204);
    expect(
      (await listOf(erin)).conversations.map((conversation) => conversation.id),
    ).toEqual([kept]);
    expect((await openAs(id, erin)).status).toBe(404);
    expect(await store.messages(id)).toEqual([]);
    expect((await openAs(kept, erin)).status).toBe(200);
  });

  it("deletes a long Conversation's every message", async () => {
    const id = await send("Long one");
    for (let i = 0; i < 15; i++)
      await send(`More ${i}`, { conversationId: id });

    expect((await deleteAs(id)).status).toBe(204);
    expect(await store.messages(id)).toEqual([]);
  });

  it("frees none of the Daily limit", async () => {
    const frank = {
      id: "auth0|frank",
      name: "Frank",
      email: "frank@example.com",
    };
    const id = await send("Spend something", { user: frank });
    const before = (await listOf(frank)).dailyLimit;

    await deleteAs(id, frank);

    expect((await listOf(frank)).dailyLimit).toEqual(before);
  });

  it("refuses with 409 while the Conversation's reply is in flight", async () => {
    const gina = { id: "auth0|gina", name: "Gina", email: "gina@example.com" };
    const other = await send("Another one", { user: gina });
    const held = fakeModel({ reply: "Done." });
    held.hold();
    const holding = repliesAction({
      store,
      limits: defaultLimits,
      model: held,
      now: () => clock,
      shellUrl,
    });
    tick();
    const response = await holding({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({ text: "Hello", ...fromWorker }),
      }),
      context: signedIn(gina),
    });
    const events = parseReplyEvents(response.body!);
    const { value: first } = await events.next();
    if (first?.type !== "conversation") throw new Error("No Conversation");

    const refused = await deleteAs(first.id, gina);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: "replying" });
    expect((await openAs(first.id, gina)).status).toBe(200);

    // Another of the User's Conversations can go meanwhile.
    expect((await deleteAs(other, gina)).status).toBe(204);

    held.release();
    for await (const event of events) void event;
    expect((await deleteAs(first.id, gina)).status).toBe(204);
  });

  it("refuses with 403 during an Impersonation", async () => {
    const id = await send("Bob's to keep");

    const response = await deleteAs(id, bob, { impersonator: alice });

    expect(response.status).toBe(403);
    expect((await openAs(id)).status).toBe(200);
  });

  it("refuses with 403 from another origin", async () => {
    const id = await send("Bob's too");

    const response = await deleteAs(id, bob, {
      origin: "https://elsewhere.example",
    });

    expect(response.status).toBe(403);
    expect((await openAs(id)).status).toBe(200);
  });

  it("returns 404 for another User's Conversation, leaving it be", async () => {
    const id = await send("Bob's alone");

    const response = await deleteAs(id, alice);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not-found" });
    expect((await openAs(id)).status).toBe(200);
  });

  it("returns 404 for a Conversation that doesn't exist, or is already deleted", async () => {
    const id = await send("Twice");
    await deleteAs(id);

    expect((await deleteAs(id)).status).toBe(404);
    expect((await deleteAs("01JZZZZZZZZZZZZZZZZZZZZZZZ")).status).toBe(404);
  });
});
