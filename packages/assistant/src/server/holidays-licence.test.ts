import {
  credentialContext,
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";
import { defineTool } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { dynamoClient } from "./client.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import { deleteHolidaysConversations } from "./holidays-licence.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import type { StoredToolCall } from "./store.ts";

// What a lapsed HolidayAPI licence deletes: Conversations made through the
// reply route, with `@poc/tools`' in-memory stand-in serving a Tool that
// carries Holidays' data and one that doesn't.

const { store, tableName, ready } = localTable();
const client = dynamoClient(DYNAMODB_ENDPOINT);
beforeAll(() => ready);
afterAll(() => client.destroy());

const lapse = () => deleteHolidaysConversations(client, tableName);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const dana = { id: "auth0|dana", name: "Dana", email: "dana@example.com" };
const shellUrl = "https://poc.example";
const now = () => new Date("2026-12-20T10:00:00.000Z");

const apps = {
  worker: {
    tools: [
      defineTool({
        name: "find_workers",
        description: "Searches and counts Workers by name.",
        kind: "reads",
        input: z.object({}),
        output: z.object({ total: z.number() }),
        run: async () => ({ total: 2 }),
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
};

const findWorkers: FakeStep[] = [
  [{ name: "worker_find_workers", input: {} }],
  "There are 2 Workers.",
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
    tools: { apps: ["worker", "account"], client: fakeAppTools(apps) },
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
  }
  return id!;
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

describe("a lapsed HolidayAPI licence", () => {
  it("deletes the whole of a Conversation that used get_account, and keeps one that used only find_workers", async () => {
    const carried = await ask(bob, getAccount);
    const kept = await ask(bob, findWorkers);

    expect(await lapse()).toBe(1);

    // Gone as if deleted in another tab: a 404 for the tab showing it.
    expect(await opened(bob, carried)).toBe(404);
    expect(await store.messages(carried)).toEqual([]);
    expect(await store.toolCalls(carried)).toEqual([]);

    expect(await listed(bob)).toEqual([kept]);
    expect(await opened(bob, kept)).toBe(200);
    expect(await store.messages(kept)).toHaveLength(2);
    expect(await store.toolCalls(kept)).toHaveLength(1);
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

  it("deletes a long Conversation, and what a stopped run left of one", async () => {
    const long = await ask(bob, getAccount);
    for (let made = 0; made < 60; made++) {
      await store.addToolCall(
        long,
        call(`01K${String(made).padStart(23, "0")}`),
      );
    }
    // A run that stopped after the Conversation went: its calls are left.
    const left = "left-by-a-stopped-run";
    await store.addToolCall(left, call("01K1", true));
    await store.addToolCall(left, call("01K2"));

    expect(await lapse()).toBe(2);

    expect(await store.toolCalls(long)).toEqual([]);
    expect(await store.messages(long)).toEqual([]);
    expect(await store.toolCalls(left)).toEqual([]);
  });
});
