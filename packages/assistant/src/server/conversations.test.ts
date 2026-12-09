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
import { conversationLoader, conversationsLoader } from "./conversations.ts";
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
const replies = repliesAction({ store, model, now: () => clock, shellUrl });
const list = conversationsLoader({ store, now: () => clock });
const open = conversationLoader({ store, now: () => clock });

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

    const { conversations } = await listOf(bob, alice);

    expect(conversations.map((conversation) => conversation.id)).toContain(id);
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
    });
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
    });
  });

  it("says whether a reply is in flight for the Conversation", async () => {
    const dave = { id: "auth0|dave", name: "Dave", email: "dave@example.com" };
    const held = fakeModel({ reply: "Done." });
    held.hold();
    const holding = repliesAction({
      store,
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
