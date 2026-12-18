import { beforeAll, describe, expect, it } from "vitest";

import { localTable } from "../testing/index.ts";
import { deleteExpiredConversations } from "./expiry.ts";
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

describe("the daily job", () => {
  it("deletes each Conversation over 90 days from its last message, with its messages and tool calls, and leaves the rest", async () => {
    const dave = "auth0|dave";
    const erin = "auth0|erin";
    clock = new Date("2026-06-01T12:00:00.000Z");
    const at = clock.toISOString();
    const old = await conversationAt(at, dave);
    const long = await conversationAt(at, erin);
    const recent = await conversationAt("2026-09-10T12:00:00.000Z", dave);
    await store.addMessage(dave, old.id, message("m-1", at));
    await store.addToolCall(old.id, toolCall("t-1", at));
    // More than a page of each.
    for (let i = 0; i < 30; i++) {
      const n = String(i).padStart(2, "0");
      await Promise.all([
        store.addMessage(erin, long.id, message(`m-${n}`, at)),
        store.addToolCall(long.id, toolCall(`t-${n}`, at)),
      ]);
    }
    clock = new Date("2026-09-10T12:00:00.000Z");
    await store.addMessage(
      dave,
      recent.id,
      message("m-1", "2026-09-10T12:00:00.000Z"),
    );
    await store.addToolCall(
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
    }
    expect(await kept.findConversation(dave, recent.id)).toBeDefined();
    expect(await kept.messages(recent.id)).toHaveLength(1);
    expect(await kept.toolCalls(recent.id)).toHaveLength(1);
    expect(await kept.dailySpend(dave, "2026-09-10")).toBe(0.1);
  });

  it("leaves a Conversation for an hour past its 90 days, while a reply to its last message may still be on its way", async () => {
    const frank = "auth0|frank";
    const { id } = await conversationAt("2026-06-01T12:00:00.000Z", frank);
    await store.addToolCall(id, toolCall("t-1", "2026-06-01T12:01:00.000Z"));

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
