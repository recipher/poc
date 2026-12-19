import {
  credentialContext,
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { defineTool } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import {
  deleteHolidaysConversations,
  findHolidaysConversations,
  lapseLicence,
} from "./holidays-licence.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import {
  deleteKeys,
  keyPrefixes,
  type StoredProposal,
  type StoredToolCall,
  userKey,
} from "./store.ts";

// What a lapsed HolidayAPI licence deletes: Conversations made through the
// reply route, with `@poc/tools`' in-memory stand-in serving a Tool that
// carries Holidays' data and one that doesn't.

const { store, client, tableName, ready } = localTable();
beforeAll(() => ready);

const lapse = () => deleteHolidaysConversations(client, tableName);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const dana = { id: "auth0|dana", name: "Dana", email: "dana@example.com" };
const shellUrl = "https://poc.example";
const now = () => new Date("2026-12-20T10:00:00.000Z");

/** What happens while Worker's Tool runs: a test's chance to act mid-reply. */
let whileFindingWorkers = async () => {};

const apps = {
  worker: {
    tools: [
      defineTool({
        name: "find_workers",
        description: "Searches and counts Workers by name.",
        kind: "reads",
        input: z.object({}),
        output: z.object({ total: z.number() }),
        run: async () => {
          await whileFindingWorkers();
          return { total: 2 };
        },
      }),
    ],
  },
  account: {
    tools: [
      defineTool({
        name: "get_account",
        description: "One Account, by id, with its Worked Holidays.",
        kind: "reads",
        carriesHolidays: true,
        input: z.object({}),
        output: z.object({ workedHolidays: z.array(z.string()) }),
        run: async () => ({ workedHolidays: ["Día de la Independencia"] }),
      }),
    ],
  },
  time: {
    tools: [
      defineTool({
        name: "request_leave",
        description: "Asks for Leave for the User.",
        kind: "acts",
        action: "Request Leave",
        carriesHolidays: true,
        input: z.object({}),
        output: z.object({ requested: z.boolean() }),
        propose: async () => ({
          summary:
            "Annual leave, 2 days. Not counted: Christmas Day (Holiday).",
          fingerprint: "annual:2",
        }),
        done: async () => undefined,
        do: async () => ({ requested: true }),
      }),
    ],
  },
};

const findWorkers: FakeStep[] = [
  [{ name: "worker_find_workers", input: {} }],
  "There are 2 Workers.",
];
const requestLeave: FakeStep[] = [
  [{ name: "time_request_leave", input: {} }],
  "A card is waiting for you to confirm.",
];
const getAccount: FakeStep[] = [
  [{ name: "account_get_account", input: {} }],
  "It works Día de la Independencia.",
];

/** The context the auth middleware leaves for `user`. */
function signedIn(user: typeof bob) {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, user);
  context.set(impersonationContext, { offered: false });
  context.set(credentialContext, async (app) => ({
    kind: "credential",
    credential: `${app}-credential`,
  }));
  return context;
}

/**
 * `user`'s message, replied to its end by a model that takes `steps`, in
 * their Conversation `conversationId` or a new one: the Conversation's id.
 */
async function ask(
  user: typeof bob,
  steps: FakeStep[],
  conversationId?: string,
) {
  const action = repliesAction({
    store,
    model: fakeModel({ reply: steps }),
    limits: defaultLimits,
    now,
    shellUrl,
    tools: { apps: ["worker", "account", "time"], client: fakeAppTools(apps) },
    logToolCall: () => {},
  });
  const response = await action({
    request: new Request(`${shellUrl}/assistant/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: shellUrl },
      body: JSON.stringify({
        text: "A question",
        app: "worker",
        location: "/",
        pageTitle: "Workers",
        ...(conversationId && { conversationId }),
      }),
    }),
    context: signedIn(user),
  });
  expect(response.status).toBe(200);
  let id = conversationId;
  for await (const event of parseReplyEvents(response.body!)) {
    if (event.type === "conversation") id = event.id;
    if (event.type === "end") lastEnd = event.reason;
  }
  return id!;
}

/** How the last reply `ask` waited for ended. */
let lastEnd: string | undefined;

/**
 * What a run that stopped after a Conversation's row went leaves: `calls`
 * in the partition of a Conversation that's nobody's by now. Its id.
 */
async function leftByAStoppedRun(calls: StoredToolCall[]) {
  const id = "left-by-a-stopped-run";
  const created = now().toISOString();
  await store.createConversation({
    id,
    userSub: bob.id,
    title: "Left",
    created,
    updated: created,
  });
  for (const made of calls) await store.addToolCall(bob.id, id, made);
  await deleteKeys(client, tableName, [
    {
      pk: { S: userKey(bob.id) },
      sk: { S: `${keyPrefixes.conversation}${id}` },
    },
  ]);
  return id;
}

/** What opening `user`'s Conversation `id` answers the panel with. */
async function opened(user: typeof bob, id: string) {
  const response = await conversationLoader({
    store,
    limits: defaultLimits,
    now,
  })({
    request: new Request(`${shellUrl}/assistant/conversations/${id}`),
    context: signedIn(user),
    params: { id },
  });
  return response.status;
}

const listed = async (user: typeof bob) =>
  (await store.listConversations(user.id)).map(({ id }) => id);

/** A stored tool call of a reply never saved, carrying Holidays' data or not. */
const call = (id: string, carriesHolidays?: true): StoredToolCall => ({
  id,
  replyId: "reply",
  turn: 0,
  callId: "call-0-0",
  app: "account",
  tool: "get_account",
  ...(carriesHolidays && { carriesHolidays }),
  input: {},
  answer: { result: {} },
  fetched: now().toISOString(),
});

/** A Proposal waiting in a Conversation: none of Holidays' data is in it. */
const proposal = (id: string): StoredProposal => ({
  id,
  replyId: "reply",
  app: "time",
  tool: "request_leave",
  action: "Request Leave",
  input: {},
  summary: "Annual leave, 2 days",
  fingerprint: "annual:2",
  state: "to confirm",
  sid: "sid-1",
  created: now().toISOString(),
});

describe("a lapsed HolidayAPI licence", () => {
  it("deletes the whole of a Conversation that used get_account, and keeps one that used only find_workers", async () => {
    const carried = await ask(bob, getAccount);
    const kept = await ask(bob, findWorkers);
    await store.addProposal(bob.id, carried, proposal("01K1"));
    await store.addProposal(bob.id, kept, proposal("01K2"));

    expect(await lapse()).toBe(1);

    // Gone as if deleted in another tab: a 404 for the tab showing it.
    expect(await opened(bob, carried)).toBe(404);
    expect(await store.messages(carried)).toEqual([]);
    expect(await store.toolCalls(carried)).toEqual([]);
    expect(await store.proposals(carried)).toEqual([]);

    expect(await listed(bob)).toEqual([kept]);
    expect(await opened(bob, kept)).toBe(200);
    expect(await store.messages(kept)).toHaveLength(2);
    expect(await store.toolCalls(kept)).toHaveLength(1);
    expect(await store.proposals(kept)).toHaveLength(1);
  });

  it("deletes a Conversation whose only Holidays' data is a Proposal's summary", async () => {
    const proposed = await ask(bob, requestLeave);
    expect(await store.proposals(proposed)).toMatchObject([
      { summary: expect.stringContaining("Christmas Day") },
    ]);

    expect(await findHolidaysConversations(client, tableName)).toEqual({
      conversations: 1,
      users: 1,
      toolCalls: 1,
    });
    expect(await lapse()).toBe(1);

    expect(await opened(bob, proposed)).toBe(404);
    expect(await store.toolCalls(proposed)).toEqual([]);
    expect(await store.proposals(proposed)).toEqual([]);
  });

  it("deletes one whose reply carried Holidays' data only once, among replies that didn't, whoever's it is", async () => {
    const bobs = await ask(bob, findWorkers);
    await ask(bob, getAccount, bobs);
    await ask(bob, findWorkers, bobs);
    const danas = await ask(dana, getAccount);
    const danasKept = await ask(dana, findWorkers);

    expect(await lapse()).toBe(2);

    expect(await listed(bob)).not.toContain(bobs);
    expect(await store.messages(bobs)).toEqual([]);
    expect(await store.toolCalls(bobs)).toEqual([]);
    expect(await listed(dana)).toEqual([danasKept]);
    expect(await store.messages(danas)).toEqual([]);
  });

  it("finds nothing the second time", async () => {
    await ask(bob, getAccount);
    expect(await lapse()).toBe(1);

    expect(await lapse()).toBe(0);
  });

  it("leaves nothing of a reply that was still running", async () => {
    // The reply has made its marked call and is waiting on Worker when the
    // licence lapses: what Worker answers has no Conversation to go into.
    whileFindingWorkers = async () => {
      whileFindingWorkers = async () => {};
      expect(await lapse()).toBe(1);
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await ask(bob, [
      [{ name: "account_get_account", input: {} }],
      [{ name: "worker_find_workers", input: {} }],
      "There are 2 Workers.",
    ]);

    expect(lastEnd).toBe("failed");
    expect(logged).toHaveBeenCalledWith(
      "The Assistant's reply wasn't saved:",
      new Error("The Conversation is gone"),
    );
    logged.mockRestore();
    expect(await store.toolCalls(id)).toEqual([]);
    expect(await store.messages(id)).toEqual([]);
    expect(await lapse()).toBe(0);
  });

  it("deletes a long Conversation, and what a stopped run left of one", async () => {
    const long = await ask(bob, getAccount);
    for (let made = 0; made < 60; made++) {
      await store.addToolCall(
        bob.id,
        long,
        call(`01K${String(made).padStart(23, "0")}`),
      );
    }
    // A run that stopped after the Conversation went: its calls are left.
    const left = await leftByAStoppedRun([call("01K1", true), call("01K2")]);

    expect(await lapse()).toBe(2);

    expect(await store.toolCalls(long)).toEqual([]);
    expect(await store.messages(long)).toEqual([]);
    expect(await store.toolCalls(left)).toEqual([]);
  });
});

describe("what a lapsed HolidayAPI licence would delete", () => {
  it("counts the Conversations, their Users and the marked tool calls, and deletes nothing", async () => {
    const bobs = await ask(bob, getAccount);
    await ask(bob, getAccount, bobs);
    const bobsOther = await ask(bob, getAccount);
    const danas = await ask(dana, getAccount);
    await ask(dana, findWorkers);
    // What a stopped run left: marked calls of a Conversation already gone,
    // which is nobody's by now.
    await leftByAStoppedRun([call("01K1", true)]);

    expect(await findHolidaysConversations(client, tableName)).toEqual({
      conversations: 4,
      users: 2,
      toolCalls: 5,
    });

    expect(await opened(bob, bobs)).toBe(200);
    expect(await opened(bob, bobsOther)).toBe(200);
    expect(await opened(dana, danas)).toBe(200);
    expect(await store.toolCalls(bobs)).toHaveLength(2);
    expect(await lapse()).toBe(4);
  });
});

describe("the lapsed-licence script", () => {
  /** A run of the script's steps, with what it said and whether it asked. */
  async function run({
    dryRun = false,
    typed = "delete",
  }: { dryRun?: boolean; typed?: string } = {}) {
    const said: string[] = [];
    const confirm = vi.fn(async (question: string) => {
      said.push(question);
      return typed;
    });
    const outcome = await lapseLicence(client, tableName, {
      dryRun,
      confirm,
      say: (line) => said.push(line),
    });
    return { outcome, said, confirm };
  }

  it("as a dry run, says what it found and that nothing was deleted, asks nothing and deletes nothing", async () => {
    const bobs = await ask(bob, getAccount);
    await ask(dana, getAccount);

    const { outcome, said, confirm } = await run({ dryRun: true });

    expect(outcome).toBe("dry-run");
    expect(said).toEqual([
      `Found 2 Conversations that carried Holidays’ data in ${tableName}, of 2 Users, with 2 marked tool calls.`,
      "Dry run: nothing was deleted.",
    ]);
    expect(confirm).not.toHaveBeenCalled();
    expect(await opened(bob, bobs)).toBe(200);
    expect(await store.toolCalls(bobs)).toHaveLength(1);
    expect(await lapse()).toBe(2);
  });

  it("says what it found before it asks, and deletes once “delete” is typed", async () => {
    const bobs = await ask(bob, getAccount);

    const { outcome, said, confirm } = await run();

    expect(outcome).toBe("deleted");
    expect(confirm).toHaveBeenCalledOnce();
    expect(said).toEqual([
      `Found 1 Conversations that carried Holidays’ data in ${tableName}, of 1 Users, with 1 marked tool calls.`,
      "Delete them, with everything in them? It can’t be undone. Type “delete” to go on: ",
      `Deleted 1 Conversations that carried Holidays’ data from ${tableName}, with everything in them.`,
    ]);
    expect(await opened(bob, bobs)).toBe(404);
    expect(await store.toolCalls(bobs)).toEqual([]);
  });

  it("deletes nothing when anything else is typed", async () => {
    const bobs = await ask(bob, getAccount);

    const { outcome, said } = await run({ typed: "yes" });

    expect(outcome).toBe("not-confirmed");
    expect(said.at(-1)).toBe("Nothing was deleted.");
    expect(await opened(bob, bobs)).toBe(200);
    expect(await lapse()).toBe(1);
  });

  it("stops without asking when it finds nothing, a dry run or not", async () => {
    await ask(bob, findWorkers);

    for (const dryRun of [false, true]) {
      const { outcome, said, confirm } = await run({ dryRun });
      expect(outcome).toBe(dryRun ? "dry-run" : "nothing-found");
      expect(said[0]).toBe(
        `Found 0 Conversations that carried Holidays’ data in ${tableName}, of 0 Users, with 0 marked tool calls.`,
      );
      expect(said.at(-1)).toMatch(
        /nothing was deleted\.$|^Nothing to delete\.$/,
      );
      expect(confirm).not.toHaveBeenCalled();
    }
  });

  it("says only counts: never a User, a question, a reply or a result", async () => {
    await ask(bob, getAccount);

    const dry = await run({ dryRun: true });
    const real = await run();

    const all = [...dry.said, ...real.said].join("\n");
    for (const secret of [bob.id, bob.email, bob.name, "A question", "Día"]) {
      expect(all).not.toContain(secret);
    }
  });
});
