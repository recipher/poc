import { type DynamoDBClient, ScanCommand } from "@aws-sdk/client-dynamodb";
import {
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import type { ConversationList } from "../index.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader, conversationsLoader } from "./conversations.ts";
import { deleteExpiredConversations } from "./expiry.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import {
  type Conversation,
  dynamoConversationStore,
  type StoredToolCall,
  type UserMessage,
} from "./store.ts";

/** The store's clock, which each test sets. */
let clock = new Date("2026-12-20T10:00:00.000Z");
const { store, client, tableName, ready } = localTable({
  now: () => clock,
});
beforeAll(() => ready);

/** The same table with no expiry to speak of: what's really still in it. */
const kept = dynamoConversationStore(client, tableName, {
  now: () => new Date(0),
});

const bob = "auth0|bob";

let made = 0;
/** A Conversation of `userSub`'s whose last message was at `updated`. */
async function conversationAt(
  updated: string,
  userSub = bob,
): Promise<Conversation> {
  const conversation = {
    id: `conversation-${++made}`,
    userSub,
    title: "Booking a holiday",
    created: updated,
    updated,
  };
  await store.createConversation(conversation);
  return conversation;
}

const message = (id: string, created: string): UserMessage => ({
  id,
  role: "user",
  text: "Hello",
  created,
  app: "worker",
  location: "/jobs/42",
  pageTitle: "Job 42",
  timeZone: "Europe/London",
});

const toolCall = (id: string, fetched: string): StoredToolCall => ({
  id,
  replyId: "reply-1",
  turn: 0,
  callId: "call-0-0",
  app: "worker",
  tool: "find_workers",
  input: { name: "Ada" },
  answer: { result: { workers: [] } },
  fetched,
});

describe("a Conversation 90 days after its last message", () => {
  it("is kept up to the 90 days, and gone once they're over", async () => {
    const { id } = await conversationAt("2026-09-01T12:00:00.000Z");

    clock = new Date("2026-11-30T12:00:00.000Z");
    expect(await store.findConversation(bob, id)).toMatchObject({ id });

    clock = new Date("2026-11-30T12:00:00.001Z");
    expect(await store.findConversation(bob, id)).toBeUndefined();
  });

  it("isn't listed", async () => {
    const carol = "auth0|carol";
    const old = await conversationAt("2026-09-01T12:00:00.000Z", carol);
    const recent = await conversationAt("2026-09-02T12:00:00.000Z", carol);

    clock = new Date("2026-11-30T12:00:00.000Z");
    expect((await store.listConversations(carol)).map(({ id }) => id)).toEqual([
      recent.id,
      old.id,
    ]);

    clock = new Date("2026-12-01T09:00:00.000Z");
    expect((await store.listConversations(carol)).map(({ id }) => id)).toEqual([
      recent.id,
    ]);
  });

  it("takes no message, and can't be brought back by one", async () => {
    const { id } = await conversationAt("2026-09-01T12:00:00.000Z");
    clock = new Date("2026-12-01T09:00:00.000Z");
    const sent = clock.toISOString();

    expect(await store.addMessage(bob, id, message("m-1", sent))).toBe(false);
    expect(await store.touchConversation(bob, id, sent)).toBe(false);

    expect(await store.messages(id)).toEqual([]);
    expect(await store.findConversation(bob, id)).toBeUndefined();
  });

  it("is kept for 90 days more by each message", async () => {
    const { id } = await conversationAt("2026-09-01T12:00:00.000Z");
    clock = new Date("2026-11-30T11:00:00.000Z");
    const sent = clock.toISOString();

    expect(await store.addMessage(bob, id, message("m-1", sent))).toBe(true);

    clock = new Date("2027-02-28T11:00:00.000Z");
    expect(await store.findConversation(bob, id)).toMatchObject({
      updated: sent,
    });
    clock = new Date("2027-02-28T11:00:00.001Z");
    expect(await store.findConversation(bob, id)).toBeUndefined();
  });
});

describe("the routes, for a Conversation past its 90 days", () => {
  const shellUrl = "https://poc.example";
  const routes = { store, now: () => clock, limits: defaultLimits };
  const model = fakeModel({ reply: "Sure." });

  /** The context the auth middleware leaves for the User `userSub`. */
  function signedIn(userSub: string) {
    const context = new RouterContextProvider();
    context.set(sidContext, "sid-1");
    context.set(userContext, {
      id: userSub,
      name: "Heidi",
      email: "heidi@example.com",
    });
    context.set(impersonationContext, { offered: false });
    return context;
  }

  it("answer that it isn't found, and don't list it", async () => {
    const heidi = "auth0|heidi";
    const sent = "2026-09-01T12:00:00.000Z";
    const { id } = await conversationAt(sent, heidi);
    clock = new Date(sent);
    await store.addMessage(heidi, id, message("m-1", sent));
    clock = new Date("2026-11-30T12:00:00.001Z");

    const opened = await conversationLoader(routes)({
      request: new Request(`${shellUrl}/assistant/conversations/${id}`),
      context: signedIn(heidi),
      params: { id },
    });
    expect(opened.status).toBe(404);
    expect(await opened.json()).toEqual({ error: "not-found" });

    const replied = await repliesAction({ ...routes, model, shellUrl })({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({
          conversationId: id,
          text: "Still there?",
          app: "worker",
          location: "/jobs/42",
          pageTitle: "Job 42",
        }),
      }),
      context: signedIn(heidi),
    });
    expect(replied.status).toBe(404);
    expect(await replied.json()).toEqual({ error: "not-found" });
    expect(model.requests).toEqual([]);
    expect((await kept.messages(id)).map(({ id }) => id)).toEqual(["m-1"]);

    const listed = await conversationsLoader(routes)({
      request: new Request(`${shellUrl}/assistant/conversations`),
      context: signedIn(heidi),
      params: {},
    });
    expect(((await listed.json()) as ConversationList).conversations).toEqual(
      [],
    );
  });
});

describe("the daily job", () => {
  it("deletes each Conversation over 90 days from its last message, with its messages, tool calls and Proposals, and leaves the rest", async () => {
    const dave = "auth0|dave";
    const erin = "auth0|erin";
    clock = new Date("2026-06-01T12:00:00.000Z");
    const at = clock.toISOString();
    const old = await conversationAt(at, dave);
    const long = await conversationAt(at, erin);
    const recent = await conversationAt("2026-09-10T12:00:00.000Z", dave);
    await store.addMessage(dave, old.id, message("m-1", at));
    await store.addToolCall(dave, old.id, toolCall("t-1", at));
    await store.addProposal(dave, old.id, {
      id: "p-1",
      replyId: "reply-1",
      app: "time",
      tool: "request_leave",
      action: "Request Leave",
      input: { days: 2 },
      summary: "Annual leave, 2 days",
      fingerprint: "annual:2",
      state: "to confirm",
      created: at,
    });
    // More than a page of each.
    for (let i = 0; i < 30; i++) {
      const n = String(i).padStart(2, "0");
      await Promise.all([
        store.addMessage(erin, long.id, message(`m-${n}`, at)),
        store.addToolCall(erin, long.id, toolCall(`t-${n}`, at)),
      ]);
    }
    clock = new Date("2026-09-10T12:00:00.000Z");
    await store.addMessage(
      dave,
      recent.id,
      message("m-1", "2026-09-10T12:00:00.000Z"),
    );
    await store.addToolCall(
      dave,
      recent.id,
      toolCall("t-1", "2026-09-10T12:00:00.000Z"),
    );
    await store.addDailySpend(dave, "2026-09-10", 0.1, new Date("2026-09-11"));

    const deleted = await deleteExpiredConversations(
      client,
      tableName,
      new Date("2026-09-10T12:00:00.000Z"),
    );

    expect(deleted).toBe(2);
    for (const { id, userSub } of [old, long]) {
      expect(await kept.findConversation(userSub, id)).toBeUndefined();
      expect(await kept.messages(id)).toEqual([]);
      expect(await kept.toolCalls(id)).toEqual([]);
      expect(await kept.proposals(id)).toEqual([]);
    }
    expect(await kept.findConversation(dave, recent.id)).toBeDefined();
    expect(await kept.messages(recent.id)).toHaveLength(1);
    expect(await kept.toolCalls(recent.id)).toHaveLength(1);
    expect(await kept.dailySpend(dave, "2026-09-10")).toBe(0.1);
  });

  it("leaves a Conversation for an hour past its 90 days, while a reply to its last message may still be on its way", async () => {
    const frank = "auth0|frank";
    const { id } = await conversationAt("2026-06-01T12:00:00.000Z", frank);
    await store.addToolCall(
      frank,
      id,
      toolCall("t-1", "2026-06-01T12:01:00.000Z"),
    );

    expect(
      await deleteExpiredConversations(
        client,
        tableName,
        new Date("2026-08-30T13:00:00.000Z"),
      ),
    ).toBe(0);
    expect(await kept.findConversation(frank, id)).toBeDefined();
    expect(await kept.toolCalls(id)).toHaveLength(1);

    expect(
      await deleteExpiredConversations(
        client,
        tableName,
        new Date("2026-08-30T13:00:00.001Z"),
      ),
    ).toBe(1);
    expect(await kept.findConversation(frank, id)).toBeUndefined();
    expect(await kept.toolCalls(id)).toEqual([]);
  });

  it("deletes nothing of a Conversation used since it was found past its 90 days", async () => {
    const gina = "auth0|gina";
    const at = "2026-06-01T12:00:00.000Z";
    const { id } = await conversationAt(at, gina);
    clock = new Date(at);
    await store.addMessage(gina, id, message("m-1", at));
    await store.addToolCall(gina, id, toolCall("t-1", at));
    // A server whose clock is far behind the job's sends a message once
    // the job has read which Conversations are past their days.
    const usedAt = "2026-09-10T11:59:00.000Z";
    const racing = {
      async send(command: unknown) {
        const output: unknown = await client.send(command as ScanCommand);
        if (command instanceof ScanCommand) {
          await kept.addMessage(gina, id, message("m-2", usedAt));
        }
        return output;
      },
    } as unknown as DynamoDBClient;

    expect(
      await deleteExpiredConversations(
        racing,
        tableName,
        new Date("2026-09-10T12:00:00.000Z"),
      ),
    ).toBe(0);

    expect(await kept.findConversation(gina, id)).toMatchObject({
      updated: usedAt,
    });
    expect((await kept.messages(id)).map(({ id }) => id)).toEqual([
      "m-1",
      "m-2",
    ]);
    expect(await kept.toolCalls(id)).toHaveLength(1);
  });

  it("deletes nothing when there's nothing past its 90 days", async () => {
    expect(
      await deleteExpiredConversations(
        client,
        tableName,
        new Date("2026-09-10T12:00:00.000Z"),
      ),
    ).toBe(0);
  });
});
