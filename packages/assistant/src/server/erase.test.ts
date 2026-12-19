import { beforeAll, describe, expect, it } from "vitest";

import { localTable } from "../testing/index.ts";
import { eraseFound, eraseUser, findUser, isAuth0Sub } from "./erase.ts";
import { withoutReplaced } from "./replaced.ts";
import type {
  AssistantMessage,
  StoredProposal,
  StoredToolCall,
  UserMessage,
} from "./store.ts";

const { store, client, tableName, ready } = localTable();
beforeAll(() => ready);

const erase = (userSub: string) => eraseUser(client, tableName, userSub);

/** Ids that sort in the order made, as the routes' ULIDs do. */
let made = 0;
const nextId = () => `01J${String(++made).padStart(23, "0")}`;

const created = "2026-12-01T10:00:00.000Z";
const day = "2026-12-01";
const later = new Date("2026-12-02T00:00:00.000Z");

/** A new Conversation of `userSub`'s, with no messages yet; its id. */
async function conversation(userSub: string, title = "Hello") {
  const id = nextId();
  await store.createConversation({
    id,
    userSub,
    title,
    created,
    updated: created,
  });
  return id;
}

/** `owner`'s message `text` in their Conversation, sent by `impersonatorSub` if given. */
async function said(
  owner: string,
  conversationId: string,
  text: string,
  impersonatorSub?: string,
) {
  const message: UserMessage = {
    id: nextId(),
    role: "user",
    text,
    created,
    app: "worker",
    location: "/workers",
    pageTitle: "Workers",
    timeZone: "Europe/London",
    ...(impersonatorSub && { impersonatorSub }),
  };
  expect(await store.addMessage(owner, conversationId, message)).toBe(true);
  return message.id;
}

/** Keeps `calls` tool calls of the reply `replyId` in `owner`'s Conversation. */
async function toolCalls(
  owner: string,
  conversationId: string,
  replyId: string,
  calls: number,
) {
  for (let turn = 0; turn < calls; turn++) {
    const call: StoredToolCall = {
      id: nextId(),
      replyId,
      turn,
      callId: `call-${turn}-0`,
      app: "worker",
      tool: "find_workers",
      input: { name: "Dana" },
      answer: { result: { workers: [] } },
      fetched: created,
    };
    await store.addToolCall(owner, conversationId, call);
  }
}

/** Keeps a Proposal of the reply `replyId` in the Conversation, made by `impersonatorSub` if given. */
async function proposed(
  owner: string,
  conversationId: string,
  replyId: string,
  impersonatorSub?: string,
) {
  const proposal: StoredProposal = {
    id: nextId(),
    replyId,
    app: "time",
    tool: "request_leave",
    action: "Request Leave",
    input: { days: 2 },
    summary: "Annual leave, 2 days",
    fingerprint: "annual:2",
    state: "to confirm",
    sid: "sid-1",
    ...(impersonatorSub && { impersonatorSub }),
    created,
  };
  await store.addProposal(owner, conversationId, proposal);
}

/** A reply `text` in `owner`'s Conversation, with `calls` tool calls; its id. */
async function replied(
  owner: string,
  conversationId: string,
  text: string,
  { calls = 0, endReason = "complete" as AssistantMessage["endReason"] } = {},
) {
  const id = nextId();
  await toolCalls(owner, conversationId, id, calls);
  const reply: AssistantMessage = {
    id,
    role: "assistant",
    text,
    created,
    modelId: "fake",
    usage: { input: 1, output: 1, cacheWrite: 0, cacheRead: 0 },
    endReason,
    ...(calls > 0 && { apps: ["worker"] }),
  };
  expect(await store.addMessage(owner, conversationId, reply)).toBe(true);
  return id;
}

const texts = async (conversationId: string) =>
  (await store.messages(conversationId)).map(({ text }) => text);
const callsFor = async (conversationId: string) =>
  (await store.toolCalls(conversationId)).map(({ replyId }) => replyId);

describe("erasing a User", () => {
  it("deletes every Conversation they own, with its messages and tool calls, and their Daily limit counters", async () => {
    const erin = "auth0|erin-1";
    const bob = "auth0|bob-1";
    // The first holds more than one batch of deletes takes.
    const erins: string[] = [];
    for (let index = 0; index < 3; index++) {
      const id = await conversation(erin);
      await said(erin, id, "Who works at Brightside?");
      await replied(erin, id, "Nobody.", { calls: index === 0 ? 30 : 1 });
      erins.push(id);
    }
    await store.addDailySpend(erin, day, 0.2, later);
    await store.addDailySpend(erin, "2026-11-30", 0.1, later);
    await store.startReply(
      erin,
      { conversationId: erins[0]!, replyId: "reply-1", expires: later },
      new Date(created),
    );

    const bobs = await conversation(bob);
    await said(bob, bobs, "Hi");
    const bobsReply = await replied(bob, bobs, "Hello Bob.", { calls: 1 });
    await store.addDailySpend(bob, day, 0.05, later);

    const erased = await erase(erin);

    expect(erased).toMatchObject({ conversations: 3, dailyLimitCounters: 2 });
    expect(await store.listConversations(erin)).toEqual([]);
    for (const id of erins) {
      expect(await store.findConversation(erin, id)).toBeUndefined();
      expect(await texts(id)).toEqual([]);
      expect(await callsFor(id)).toEqual([]);
    }
    expect(await store.dailySpend(erin, day)).toBe(0);
    expect(await store.dailySpend(erin, "2026-11-30")).toBe(0);
    expect(await store.replying(erin, new Date(created))).toBeUndefined();

    expect(await store.listConversations(bob)).toHaveLength(1);
    expect(await texts(bobs)).toEqual(["Hi", "Hello Bob."]);
    expect(await callsFor(bobs)).toEqual([bobsReply]);
    expect(await store.dailySpend(bob, day)).toBe(0.05);
  });

  it("deletes each message they sent as an Impersonator in another User's Conversation, with the reply to it and its tool calls, and leaves the rest", async () => {
    const ivy = "auth0|ivy-2";
    const bob = "auth0|bob-2";
    const id = await conversation(bob, "Who is on leave?");
    await said(bob, id, "Who is on leave?");
    const bobsReply = await replied(bob, id, "Dana is.", { calls: 2 });
    await said(bob, id, "Show me Dana's payslip", ivy);
    await replied(bob, id, "Here it is.", { calls: 3 });
    await said(bob, id, "And her manager?", ivy);
    await replied(bob, id, "Sam.");
    await said(bob, id, "Thanks");
    const lastReply = await replied(bob, id, "Any time.", { calls: 1 });

    const erased = await erase(ivy);

    expect(erased).toMatchObject({
      conversations: 0,
      impersonatorMessages: 2,
      impersonatorReplies: 2,
      impersonatorToolCalls: 3,
      impersonatedConversations: 1,
      emptiedConversations: 0,
    });
    expect(await texts(id)).toEqual([
      "Who is on leave?",
      "Dana is.",
      "Thanks",
      "Any time.",
    ]);
    expect(await callsFor(id)).toEqual([bobsReply, bobsReply, lastReply]);
    expect(await store.findConversation(bob, id)).toMatchObject({
      title: "Who is on leave?",
    });
  });

  it("deletes the Proposal on a reply to their message, and leaves the User's own", async () => {
    const ivy = "auth0|ivy-proposal";
    const bob = "auth0|bob-proposal";
    const id = await conversation(bob);
    await said(bob, id, "Two days off, please");
    const bobsReply = await replied(bob, id, "A card is waiting.");
    await proposed(bob, id, bobsReply);
    await said(bob, id, "Make it three", ivy);
    const ivysReply = await replied(bob, id, "A card is waiting.", {
      calls: 1,
    });
    await proposed(bob, id, ivysReply, ivy);

    expect(await erase(ivy)).toMatchObject({
      impersonatorMessages: 1,
      impersonatorReplies: 1,
      impersonatorToolCalls: 1,
      impersonatorProposals: 1,
    });

    expect(await store.proposals(id)).toEqual([
      expect.objectContaining({ replyId: bobsReply }),
    ]);
    expect(await erase(ivy)).toMatchObject({
      impersonatedConversations: 0,
      impersonatorProposals: 0,
    });
  });

  it("deletes the Proposals in the Conversations they own", async () => {
    const erin = "auth0|erin-proposal";
    const id = await conversation(erin);
    await said(erin, id, "Two days off, please");
    await proposed(erin, id, await replied(erin, id, "A card is waiting."));

    await erase(erin);

    expect(await store.proposals(id)).toEqual([]);
  });

  it("deletes every reply to their message, when it was tried again", async () => {
    const ivy = "auth0|ivy-3";
    const bob = "auth0|bob-3";
    const id = await conversation(bob);
    await said(bob, id, "Hello");
    await replied(bob, id, "Hello Bob.");
    await said(bob, id, "Find Dana", ivy);
    await replied(bob, id, "Looking", { calls: 1, endReason: "failed" });
    await replied(bob, id, "Dana is in Leeds.", { calls: 1 });

    expect(await erase(ivy)).toMatchObject({
      impersonatorMessages: 1,
      impersonatorReplies: 2,
      impersonatorToolCalls: 2,
    });

    expect(await texts(id)).toEqual(["Hello", "Hello Bob."]);
    expect(await callsFor(id)).toEqual([]);
  });

  it("leaves the replies to the User's own message, the one Try again replaced too, with their tool calls", async () => {
    const ivy = "auth0|ivy-9";
    const bob = "auth0|bob-9";
    const id = await conversation(bob);
    await said(bob, id, "Find Sam");
    const replaced = await replied(bob, id, "Looking", {
      calls: 1,
      endReason: "failed",
    });
    const bobsReply = await replied(bob, id, "Sam is in York.", { calls: 2 });
    await said(bob, id, "Find Dana", ivy);
    await replied(bob, id, "Looking", { calls: 2, endReason: "failed" });
    await replied(bob, id, "Still looking", { calls: 1, endReason: "failed" });
    await replied(bob, id, "Dana is in Leeds.", { calls: 1 });
    await said(bob, id, "Thanks");
    const lastReply = await replied(bob, id, "Any time.");

    expect(await erase(ivy)).toMatchObject({
      impersonatorMessages: 1,
      impersonatorReplies: 3,
      impersonatorToolCalls: 4,
    });

    // What's kept, the replaced reply with it, and what the transcript shows.
    const left = await store.messages(id);
    expect(left.map(({ text }) => text)).toEqual([
      "Find Sam",
      "Looking",
      "Sam is in York.",
      "Thanks",
      "Any time.",
    ]);
    expect(left.map((message) => message.id)).toContain(lastReply);
    expect(withoutReplaced(left).map(({ text }) => text)).toEqual([
      "Find Sam",
      "Sam is in York.",
      "Thanks",
      "Any time.",
    ]);
    expect(await callsFor(id)).toEqual([replaced, bobsReply, bobsReply]);
  });

  it("deletes the tool calls of a reply to their message that was never saved", async () => {
    const ivy = "auth0|ivy-8";
    const bob = "auth0|bob-8";
    const id = await conversation(bob);
    await said(bob, id, "Hello");
    const bobsReply = await replied(bob, id, "Hello Bob.", { calls: 1 });
    await said(bob, id, "Find Dana", ivy);
    // The server died mid-reply: its tool calls are kept, the reply isn't.
    await toolCalls(bob, id, nextId(), 2);
    await said(bob, id, "Thanks");
    // And the same of a reply to Bob's own message, which stays.
    const bobsLost = nextId();
    await toolCalls(bob, id, bobsLost, 1);

    expect(await erase(ivy)).toMatchObject({
      impersonatorMessages: 1,
      impersonatorReplies: 0,
      impersonatorToolCalls: 2,
    });

    expect(await texts(id)).toEqual(["Hello", "Hello Bob.", "Thanks"]);
    expect(await callsFor(id)).toEqual([bobsReply, bobsLost]);
  });

  it("leaves what another Impersonator sent, and what the User sent themselves", async () => {
    const ivy = "auth0|ivy-4";
    const ian = "auth0|ian-4";
    const bob = "auth0|bob-4";
    const id = await conversation(bob);
    await said(bob, id, "From Ian", ian);
    const iansReply = await replied(bob, id, "To Ian.", { calls: 1 });
    await said(bob, id, "From Ivy", ivy);
    await replied(bob, id, "To Ivy.", { calls: 1 });

    await erase(ivy);

    expect(await texts(id)).toEqual(["From Ian", "To Ian."]);
    expect(await callsFor(id)).toEqual([iansReply]);
    expect((await store.messages(id))[0]).toMatchObject({
      impersonatorSub: ian,
    });
  });

  it("titles a Conversation they began from the first message left", async () => {
    const ivy = "auth0|ivy-5";
    const bob = "auth0|bob-5";
    const id = await conversation(bob, "Ivy's question about Dana");
    await said(bob, id, "Ivy's question about Dana", ivy);
    await replied(bob, id, "An answer.");
    await said(
      bob,
      id,
      "  Bob's own question, which runs on for longer than a title may be  ",
    );
    await replied(bob, id, "Another.");

    await erase(ivy);

    expect(await store.findConversation(bob, id)).toMatchObject({
      title: "Bob's own question, which runs on for longer tha",
    });
    expect(await store.listConversations(bob)).toHaveLength(1);
  });

  it("deletes a Conversation left with no message", async () => {
    const ivy = "auth0|ivy-6";
    const bob = "auth0|bob-6";
    const id = await conversation(bob, "Only Ivy's");
    await said(bob, id, "Only Ivy's", ivy);
    await replied(bob, id, "Yes.", { calls: 1 });
    const other = await conversation(bob, "Bob's");
    await said(bob, other, "Bob's");

    expect(await erase(ivy)).toMatchObject({ emptiedConversations: 1 });

    expect(await store.findConversation(bob, id)).toBeUndefined();
    expect(await callsFor(id)).toEqual([]);
    expect((await store.listConversations(bob)).map(({ id }) => id)).toEqual([
      other,
    ]);
  });

  it("finds nothing more when run again", async () => {
    const ivy = "auth0|ivy-7";
    const bob = "auth0|bob-7";
    const own = await conversation(ivy);
    await said(ivy, own, "Mine");
    const id = await conversation(bob);
    await said(bob, id, "Bob's");
    await said(bob, id, "Ivy's", ivy);

    await erase(ivy);

    expect(await erase(ivy)).toEqual({
      conversations: 0,
      dailyLimitCounters: 0,
      impersonatorMessages: 0,
      impersonatorReplies: 0,
      impersonatorToolCalls: 0,
      impersonatorProposals: 0,
      impersonatedConversations: 0,
      emptiedConversations: 0,
    });
    expect(await texts(id)).toEqual(["Bob's"]);
  });
});

describe("finding what erasing a User would delete", () => {
  const find = (userSub: string) => findUser(client, tableName, userSub);

  /** Everything the Assistant holds of `ivy`, and something of `bob`'s. */
  async function seeded(ivy: string, bob: string) {
    const own = await conversation(ivy);
    await said(ivy, own, "Mine");
    await replied(ivy, own, "Yours.", { calls: 2 });
    await store.addDailySpend(ivy, day, 0.2, later);
    const shared = await conversation(bob, "Bob's");
    await said(bob, shared, "Bob's");
    const bobsReply = await replied(bob, shared, "Hello Bob.", { calls: 1 });
    await said(bob, shared, "Ivy's", ivy);
    await replied(bob, shared, "Looking", { calls: 1, endReason: "failed" });
    const found = await replied(bob, shared, "Found.", { calls: 2 });
    await proposed(bob, shared, found, ivy);
    const emptied = await conversation(bob, "Only Ivy's");
    await said(bob, emptied, "Only Ivy's", ivy);
    return { own, shared, emptied, bobsReply };
  }

  const counts = {
    conversations: 1,
    dailyLimitCounters: 1,
    impersonatorMessages: 2,
    impersonatorReplies: 2,
    impersonatorToolCalls: 3,
    impersonatorProposals: 1,
    impersonatedConversations: 2,
    emptiedConversations: 1,
  };

  it("counts what would go, and deletes nothing", async () => {
    const ivy = "auth0|ivy-8";
    const bob = "auth0|bob-8";
    const { own, shared, emptied, bobsReply } = await seeded(ivy, bob);

    const found = await find(ivy);

    expect(found.counts).toEqual(counts);
    expect(found.nothing).toBe(false);
    expect(await texts(own)).toEqual(["Mine", "Yours."]);
    expect(await callsFor(own)).toHaveLength(2);
    expect(await store.dailySpend(ivy, day)).toBe(0.2);
    expect(await texts(shared)).toEqual([
      "Bob's",
      "Hello Bob.",
      "Ivy's",
      "Looking",
      "Found.",
    ]);
    expect(await callsFor(shared)).toHaveLength(4);
    expect(await callsFor(shared)).toContain(bobsReply);
    expect(await store.proposals(shared)).toHaveLength(1);
    expect(await store.findConversation(bob, emptied)).toMatchObject({
      title: "Only Ivy's",
    });
    expect(await texts(emptied)).toEqual(["Only Ivy's"]);
    // Found again, the same: finding changed nothing.
    expect((await find(ivy)).counts).toEqual(counts);
  });

  it("is what erasing it then deletes and reports, leaving nothing to find", async () => {
    const ivy = "auth0|ivy-9";
    const bob = "auth0|bob-9";
    const { own, shared, emptied, bobsReply } = await seeded(ivy, bob);

    const erased = await eraseFound(client, tableName, await find(ivy));

    expect(erased).toEqual(counts);
    expect(await store.findConversation(ivy, own)).toBeUndefined();
    expect(await texts(own)).toEqual([]);
    expect(await texts(shared)).toEqual(["Bob's", "Hello Bob."]);
    expect(await callsFor(shared)).toEqual([bobsReply]);
    expect(await store.proposals(shared)).toEqual([]);
    expect(await store.findConversation(bob, emptied)).toBeUndefined();
    expect(await find(ivy)).toMatchObject({
      nothing: true,
      counts: {
        conversations: 0,
        dailyLimitCounters: 0,
        impersonatorMessages: 0,
        impersonatorReplies: 0,
        impersonatorToolCalls: 0,
        impersonatorProposals: 0,
        impersonatedConversations: 0,
        emptiedConversations: 0,
      },
    });
  });

  it("finds nothing of a User the Assistant holds nothing of", async () => {
    expect((await find("auth0|nobody-10")).nothing).toBe(true);
  });

  it("finds an in-flight marker alone, though no count names it", async () => {
    const ivy = "auth0|ivy-11";
    await store.startReply(
      ivy,
      { conversationId: "gone", replyId: "reply-1", expires: later },
      new Date(created),
    );

    const found = await find(ivy);

    expect(found.nothing).toBe(false);
    await eraseFound(client, tableName, found);
    expect(await store.replying(ivy, new Date(created))).toBeUndefined();
  });
});

describe("an Auth0 `sub`", () => {
  it.each(["auth0|64f0c1a2b3", "google-oauth2|1234567890"])(
    "is %s",
    (userSub) => {
      expect(isAuth0Sub(userSub)).toBe(true);
    },
  );

  it("may hold an @, as an enterprise connection's does", () => {
    expect(isAuth0Sub("waad|dana@example.com")).toBe(true);
    expect(isAuth0Sub("samlp|acme|dana@example.com")).toBe(true);
  });

  it.each(["dana@example.com", "dana", "", "auth0|", "|64f0c1a2b3"])(
    "isn't %j",
    (typed) => {
      expect(isAuth0Sub(typed)).toBe(false);
    },
  );
});
