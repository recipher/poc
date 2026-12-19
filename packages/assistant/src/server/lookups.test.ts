import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { defineTool, notFound, type ToolCallLog } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import { signInAgainReply } from "./reply-tools.ts";

// A reply that looks things up: the scripted fake model asks for Tools, and
// `@poc/tools`' in-memory stand-in serves them, with no HTTP.

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const shellUrl = "https://poc.example";
const start = new Date("2026-12-20T10:00:00.000Z");

const kenjis = [
  { id: "w1", name: "Kenji Watanabe", link: "/worker/workers/w1" },
  { id: "w2", name: "Kenji Sato", link: "/worker/workers/w2" },
];

/** Worker's stand-in: a search by name, and one Worker by id. */
function workerApp({ onFind }: { onFind?: () => Promise<void> } = {}) {
  const findWorkers = defineTool({
    name: "find_workers",
    description: "Searches and counts Workers by name.",
    kind: "reads",
    input: z.object({ query: z.string().optional() }),
    output: z.object({
      total: z.number(),
      workers: z.array(
        z.object({ id: z.string(), name: z.string(), link: z.string() }),
      ),
    }),
    async run({ query = "" }) {
      await onFind?.();
      const workers = kenjis.filter(({ name }) =>
        name.toLowerCase().includes(query.toLowerCase()),
      );
      return { total: workers.length, workers };
    },
  });
  const getWorker = defineTool({
    name: "get_worker",
    description: "One Worker, by id.",
    kind: "reads",
    input: z.object({ id: z.string() }),
    output: z.object({ id: z.string(), name: z.string() }),
    async run({ id }) {
      return kenjis.find((worker) => worker.id === id) ?? notFound("Worker");
    },
  });
  return { tools: [findWorkers, getWorker] };
}

/** Account's stand-in. */
const accountApp = {
  tools: [
    defineTool({
      name: "find_accounts",
      description: "Searches and counts Accounts by name.",
      kind: "reads",
      input: z.object({ query: z.string().optional() }),
      output: z.object({ total: z.number() }),
      run: async () => ({ total: 1 }),
    }),
    defineTool({
      name: "get_account",
      description: "One Account, by id, with its Worked Holidays.",
      kind: "reads",
      carriesHolidays: true,
      input: z.object({ id: z.string() }),
      output: z.object({ workedHolidays: z.array(z.string()) }),
      run: async () => ({ workedHolidays: ["Día de la Independencia"] }),
    }),
  ],
};

/**
 * The context the auth middleware leaves for Bob, whose Session signs a new
 * credential for each call, numbered, or has none to sign with (`without`).
 */
function signedIn(without?: "no-id-token" | "not-configured") {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, bob);
  context.set(impersonationContext, { offered: false });
  let signed = 0;
  context.set(credentialContext, async (app): Promise<IssuedCredential> =>
    without
      ? { kind: "unavailable", reason: without }
      : { kind: "credential", credential: `${app}-credential-${++signed}` },
  );
  return context;
}

function post(text: string, conversationId?: string) {
  return new Request(`${shellUrl}/assistant/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: shellUrl },
    body: JSON.stringify({
      text,
      app: "worker",
      location: "/",
      pageTitle: "Workers",
      ...(conversationId && { conversationId }),
    }),
  });
}

function setUp({
  steps,
  apps = { worker: workerApp() },
  flagged = ["worker"],
  waitMs,
}: {
  steps?: FakeStep[];
  apps?: Parameters<typeof fakeAppTools>[0];
  flagged?: string[];
  waitMs?: number;
} = {}) {
  const model = fakeModel(steps && { reply: steps });
  const client = fakeAppTools(apps);
  const clock = { now: start };
  const logged: ToolCallLog[] = [];
  const dropped: string[] = [];
  const action = repliesAction({
    store,
    model,
    limits: defaultLimits,
    now: () => clock.now,
    shellUrl,
    tools: {
      apps: flagged,
      client,
      waitMs,
      log: (message) => dropped.push(message),
      logUnlisted: () => {},
    },
    logToolCall: (entry) => logged.push(entry),
  });
  /** Bob's message, replied to its end: the stream's events and what's kept. */
  async function ask(
    text: string,
    {
      context = signedIn(),
      conversationId,
    }: { context?: RouterContextProvider; conversationId?: string } = {},
  ) {
    const response = await action({
      request: post(text, conversationId),
      context,
    });
    expect(response.status).toBe(200);
    const events: ReplyEvent[] = [];
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
    }
    const { id } = events[0] as { id: string };
    const messages = await store.messages(id);
    return {
      id,
      events,
      text: events
        .flatMap((event) => (event.type === "text" ? [event.text] : []))
        .join(""),
      reply: messages.at(-1)!,
      toolCalls: await store.toolCalls(id),
    };
  }
  return { ask, model, client, clock, logged, dropped };
}

const minutes = (count: number) => new Date(start.getTime() + count * 60_000);

/** Asks for Workers called Kenji, then answers with how many it found. */
const countKenjis: FakeStep[] = [
  [{ name: "worker_find_workers", input: { query: "kenji" } }],
  ([found]) =>
    `There are ${(found.content.result as { total: number }).total} Workers called Kenji.`,
];

describe("a reply that looks things up", () => {
  it("offers the model the Apps' Tools, runs the one it asks for, and answers from its result", async () => {
    const { ask, model } = setUp({ steps: countKenjis });

    const { text, events, reply } = await ask(
      "How many Workers are called Kenji?",
    );

    expect(text).toBe("There are 2 Workers called Kenji.");
    expect(events.at(-1)).toEqual({
      type: "end",
      reason: "complete",
      apps: ["worker"],
    });
    expect(reply).toMatchObject({
      role: "assistant",
      text: "There are 2 Workers called Kenji.",
      endReason: "complete",
    });

    // The same Tools for both model calls, each named after its App, with
    // nothing asking Bedrock for strict mode.
    expect(model.requests).toHaveLength(2);
    expect(model.requests[0].tools).toEqual([
      {
        name: "worker_find_workers",
        description: "Searches and counts Workers by name.",
        input: expect.objectContaining({ type: "object" }),
      },
      expect.objectContaining({ name: "worker_get_worker" }),
    ]);
    expect(model.requests[1].tools).toEqual(model.requests[0].tools);

    // The result goes back in a tool-result block, as JSON, after the call.
    expect(model.requests[1].turns.slice(-2)).toEqual([
      {
        role: "assistant",
        text: "",
        toolCalls: [
          {
            id: expect.any(String),
            name: "worker_find_workers",
            input: { query: "kenji" },
          },
        ],
      },
      {
        role: "user",
        text: "",
        toolResults: [
          {
            id: model.requests[1].turns.at(-2)!.toolCalls![0].id,
            content: { result: { total: 2, workers: kenjis } },
          },
        ],
      },
    ]);
  });

  it("says which Apps it's looking in before each turn's calls, then streams the text", async () => {
    const { ask } = setUp({ steps: countKenjis });

    const { events } = await ask("How many Workers are called Kenji?");

    expect(events.map((event) => event.type)).toEqual([
      "conversation",
      "lookup",
      ...Array<string>(6).fill("text"),
      "end",
    ]);
    expect(events[1]).toEqual({ type: "lookup", apps: ["worker"] });
  });

  it("runs the calls of one turn together, each with a credential of its own", async () => {
    // Neither search returns until both have begun.
    let begun = 0;
    let both = () => {};
    const together = new Promise<void>((resolve) => (both = resolve));
    const { ask, client } = setUp({
      apps: {
        worker: workerApp({
          onFind: () => {
            if (++begun === 2) both();
            return together;
          },
        }),
      },
      steps: [
        [
          { name: "worker_find_workers", input: { query: "watanabe" } },
          { name: "worker_find_workers", input: { query: "sato" } },
        ],
        (results) =>
          results
            .map(({ content }) => (content.result as { total: number }).total)
            .join(" and "),
      ],
    });

    const { text } = await ask("How many Watanabes, and how many Satos?");

    expect(text).toBe("1 and 1");
    const credentials = client.calls.map(({ credential }) => credential);
    expect(credentials).toHaveLength(2);
    expect(new Set(credentials).size).toBe(2);
    // Neither is the one the list was asked for with.
    expect(credentials).not.toContain(client.lists[0].credential);
  });

  it("feeds a refusal back to the model and carries on, until it answers in text", async () => {
    const { ask, model } = setUp({
      steps: [
        [{ name: "worker_get_worker", input: { id: "w9" } }],
        [{ name: "worker_find_workers", input: { query: "sato" } }],
        "I can't find that Worker among those you can see, but there is a Kenji Sato.",
      ],
    });

    const { text, events } = await ask("Who is Worker w9?");

    expect(text).toMatch(/^I can't find that Worker/);
    expect(model.requests).toHaveLength(3);
    expect(model.requests[1].turns.at(-1)!.toolResults).toEqual([
      {
        id: expect.any(String),
        content: {
          refusal: {
            reason: "not_found",
            message: "No such Worker among those the User can see.",
          },
        },
      },
    ]);
    // Both turns' calls and results are there for the third model call.
    expect(model.requests[2].turns.slice(-4).map((turn) => turn.role)).toEqual([
      "assistant",
      "user",
      "assistant",
      "user",
    ]);
    expect(events.filter((event) => event.type === "lookup")).toHaveLength(2);
  });

  it("starts the text after a lookup on a line of its own, when the model spoke before it", async () => {
    const { ask, model } = setUp({
      steps: [
        {
          text: "Let me look.",
          calls: [{ name: "worker_find_workers", input: {} }],
        },
        "There are 2.",
      ],
    });

    const { text, reply } = await ask("How many Workers?");

    expect(text).toBe("Let me look.\n\nThere are 2.");
    expect(reply.text).toBe(text);
    // The model gets its own words back with the call it made after them.
    expect(model.requests[1].turns.at(-2)).toMatchObject({
      role: "assistant",
      text: "Let me look.",
    });
  });

  it("tells the model a Tool it wasn't offered is no longer offered, without asking any App", async () => {
    const { ask, model, client } = setUp({
      steps: [[{ name: "worker_delete_everything" }], "I can't do that."],
    });

    const { toolCalls, reply } = await ask("Delete everything");

    expect(model.requests[1].turns.at(-1)!.toolResults).toEqual([
      {
        id: expect.any(String),
        content: { error: "That tool is no longer offered." },
      },
    ]);
    expect(client.calls).toEqual([]);
    expect(toolCalls).toEqual([]);
    expect(reply).not.toHaveProperty("apps");
  });
});

describe("what a Conversation keeps of a lookup", () => {
  it("stores each tool call in full with the Conversation, and the Apps on the reply", async () => {
    const { ask } = setUp({
      steps: [
        [
          { name: "worker_find_workers", input: { query: "kenji" } },
          { name: "worker_get_worker", input: { id: "w9" } },
        ],
        "Two, and no w9.",
      ],
    });

    const { reply, toolCalls } = await ask("How many Kenjis, and who is w9?");

    expect(reply).toMatchObject({ role: "assistant", apps: ["worker"] });
    expect(toolCalls).toEqual([
      {
        id: expect.any(String),
        replyId: reply.id,
        turn: 0,
        callId: expect.any(String),
        app: "worker",
        tool: "find_workers",
        input: { query: "kenji" },
        answer: { result: { total: 2, workers: kenjis } },
        fetched: start.toISOString(),
      },
      {
        id: expect.any(String),
        replyId: reply.id,
        turn: 0,
        callId: expect.any(String),
        app: "worker",
        tool: "get_worker",
        input: { id: "w9" },
        answer: {
          refusal: {
            reason: "not_found",
            message: "No such Worker among those the User can see.",
          },
        },
        fetched: start.toISOString(),
      },
    ]);
  });

  it("marks each stored call of a Tool that says it carries Holidays' data, and no other", async () => {
    const { ask } = setUp({
      apps: { worker: workerApp(), account: accountApp },
      flagged: ["worker", "account"],
      steps: [
        [
          { name: "worker_find_workers", input: { query: "kenji" } },
          { name: "account_get_account", input: { id: "a1" } },
        ],
        "Two, and one Worked Holiday.",
      ],
    });

    const { toolCalls } = await ask("How many Kenjis, and when is a1 closed?");

    expect(
      toolCalls.map(({ tool, carriesHolidays }) => [tool, carriesHolidays]),
    ).toEqual([
      ["find_workers", undefined],
      ["get_account", true],
    ]);
  });

  it("sends the panel the reply's Apps and nothing of its tool calls", async () => {
    const { ask } = setUp({ steps: countKenjis });
    const { id } = await ask("How many Workers are called Kenji?");

    const response = await conversationLoader({
      store,
      limits: defaultLimits,
      now: () => start,
    })({
      request: new Request(`${shellUrl}/assistant/conversations/${id}`),
      context: signedIn(),
      params: { id },
    });

    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({
      messages: [
        { role: "user" },
        {
          role: "assistant",
          text: "There are 2 Workers called Kenji.",
          apps: ["worker"],
        },
      ],
    });
    expect(body).not.toContain("Watanabe");
    expect(body).not.toContain("find_workers");
  });

  it("deletes the tool calls with the Conversation", async () => {
    const { ask } = setUp({ steps: countKenjis });
    const { id, toolCalls } = await ask("How many Workers are called Kenji?");
    expect(toolCalls).toHaveLength(1);

    await store.deleteConversation(bob.id, id);

    expect(await store.toolCalls(id)).toEqual([]);
    expect(await store.messages(id)).toEqual([]);
  });

  it("logs each call's Tool, App, User, Conversation and reply, time, outcome and row count, and never its input or result", async () => {
    const { ask, logged } = setUp({
      steps: [
        [
          { name: "worker_find_workers", input: { query: "kenji" } },
          { name: "worker_get_worker", input: { id: "w9" } },
        ],
        "Two, and no w9.",
      ],
    });

    const { id, reply } = await ask("How many Kenjis, and who is w9?");

    // In the order they were answered, which is either.
    expect(logged).toHaveLength(2);
    expect(logged).toEqual(
      expect.arrayContaining([
        {
          tool: "find_workers",
          app: "worker",
          sub: bob.id,
          conversation: id,
          reply: reply.id,
          ms: expect.any(Number),
          outcome: "result",
          rows: 2,
        },
        {
          tool: "get_worker",
          app: "worker",
          sub: bob.id,
          conversation: id,
          reply: reply.id,
          ms: expect.any(Number),
          outcome: "not_found",
        },
      ]),
    );
    expect(JSON.stringify(logged)).not.toMatch(/kenji|w9/i);
  });

  it("tells the App which Conversation and reply each call is for, for its own log", async () => {
    const { ask, client } = setUp({ steps: countKenjis });

    const { id, reply } = await ask("How many Workers are called Kenji?");

    expect(client.calls).toEqual([
      {
        app: "worker",
        name: "find_workers",
        input: { query: "kenji" },
        asked: { conversation: id, reply: reply.id },
        credential: expect.any(String),
      },
    ]);
  });
});

describe("gathering the Apps' Tools", () => {
  it("asks every flagged App at the start of a reply, and offers every User the same list in a fixed order", async () => {
    const { ask, model, client } = setUp({
      apps: { worker: workerApp(), account: accountApp },
      // The order the Apps are flagged in, whichever answers first.
      flagged: ["account", "worker"],
    });

    await ask("Hello");

    expect(client.lists.map(({ app }) => app)).toEqual(["account", "worker"]);
    expect(model.requests[0].tools!.map(({ name }) => name)).toEqual([
      "account_find_accounts",
      "account_get_account",
      "worker_find_workers",
      "worker_get_worker",
    ]);
  });

  it("keeps each list for 5 minutes, then asks again", async () => {
    const { ask, client, clock } = setUp();

    await ask("Hello");
    clock.now = minutes(4);
    await ask("Hello again");
    expect(client.lists).toHaveLength(1);

    clock.now = minutes(6);
    await ask("And again");
    expect(client.lists).toHaveLength(2);
  });

  it("uses an App's last known list when it doesn't answer", async () => {
    const { ask, client, clock, model } = setUp();
    await ask("Hello");

    clock.now = minutes(6);
    client.answer("worker", { kind: "unavailable", why: "network" });
    await ask("Hello again");

    expect(client.lists).toHaveLength(2);
    expect(model.requests[1].tools!.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      "worker_get_worker",
    ]);
  });

  it("waits no longer than it's given for a silent App, and leaves out one with no known list", async () => {
    const { ask, client, model } = setUp({
      apps: { worker: workerApp(), account: accountApp },
      flagged: ["worker", "account"],
      waitMs: 20,
    });
    client.answer("account", "never");

    const { text } = await ask("Hello");

    expect(text).not.toBe("");
    expect(model.requests[0].tools!.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      "worker_get_worker",
    ]);
  });

  it("counts a flagged App that serves no Tools yet as offering none", async () => {
    const { ask, client, model } = setUp();
    client.answer("worker", { kind: "no_such_tool" });

    await ask("Hello");
    await ask("Hello again");

    expect(model.requests[0]).not.toHaveProperty("tools");
    // None is a list like any other: it isn't asked for again within 5 minutes.
    expect(client.lists).toHaveLength(1);
  });

  it("drops and logs a malformed Tool, and one whose name is over 64 characters with its App's slug, and keeps the rest", async () => {
    const { ask, client, model, dropped } = setUp();
    const tool = {
      description: "Finds things.",
      input: { type: "object", properties: {} },
      kind: "reads",
    };
    client.listing("worker", [
      { ...tool, name: "find_workers" },
      { ...tool, name: "no description", description: undefined },
      { ...tool, name: "bad name!" },
      { ...tool, name: "not_an_object", input: { type: "string" } },
      { ...tool, name: "x".repeat(58) },
      { ...tool, name: "y".repeat(57) },
    ]);

    await ask("Hello");

    expect(model.requests[0].tools!.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      `worker_${"y".repeat(57)}`,
    ]);
    expect(dropped).toHaveLength(4);
    expect(dropped.at(-1)).toContain("over 64 characters");
  });

  it("offers a Tool that acts too, and takes one that doesn't say for one that acts: its App is only asked to propose", async () => {
    const { ask, client, model } = setUp({
      steps: [
        [{ name: "worker_find_workers" }, { name: "worker_does_not_say" }],
        "Done.",
      ],
    });
    const tool = {
      description: "Does things.",
      input: { type: "object", properties: {} },
    };
    client.listing("worker", [
      { ...tool, name: "find_workers", kind: "reads" },
      { ...tool, name: "request_leave", kind: "acts" },
      { ...tool, name: "does_not_say" },
    ]);

    await ask("Hello");

    expect(model.requests[0].tools!.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      "worker_request_leave",
      "worker_does_not_say",
    ]);
    expect(client.calls.map(({ name, step }) => ({ name, step }))).toEqual([
      { name: "find_workers", step: undefined },
      { name: "does_not_say", step: "propose" },
    ]);
  });

  it("asks an App again for the next reply once one of its Tools has gone", async () => {
    const { ask, client, model } = setUp({
      steps: [[{ name: "worker_get_worker", input: { id: "w1" } }], "Gone."],
    });
    await ask("Hello");
    client.answer("worker", { kind: "no_such_tool" });

    const { reply } = await ask("Who is w1?");

    expect(model.requests.at(-1)!.turns.at(-1)!.toolResults).toEqual([
      {
        id: expect.any(String),
        content: { error: "That tool is no longer offered." },
      },
    ]);
    expect(reply).toMatchObject({ endReason: "complete" });
    expect(client.lists).toHaveLength(1);

    await ask("Hello again");
    expect(client.lists).toHaveLength(2);
  });
});

describe("a Session that can't prove its User to an App", () => {
  it("is asked to sign in again, with no model or App called, when it has no ID token", async () => {
    const { ask, model, client } = setUp({ steps: countKenjis });

    const { text, events, reply } = await ask(
      "How many Workers are called Kenji?",
      { context: signedIn("no-id-token") },
    );

    expect(text).toBe(signInAgainReply);
    expect(text).toMatch(/^Sign in again before I can look things up/);
    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });
    expect(reply).toMatchObject({
      text: signInAgainReply,
      endReason: "complete",
      usage: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
    });
    expect(reply).not.toHaveProperty("usageEstimated");
    expect(model.requests).toEqual([]);
    expect(client.lists).toEqual([]);
  });

  it("replies without Tools where the Shell has no key to sign with", async () => {
    const { ask, model, client } = setUp();

    const { text } = await ask("Hello", {
      context: signedIn("not-configured"),
    });

    expect(text).toMatch(/^This is the Assistant's made-up reply/);
    expect(model.requests[0]).not.toHaveProperty("tools");
    expect(client.lists).toEqual([]);
  });
});

describe("the fake model's directive", () => {
  it("makes the calls a User's message directs, several to a message, then reports what each found", async () => {
    const warn = vi.spyOn(console, "warn");
    const { ask, client } = setUp();

    const { text, reply } = await ask(
      [
        "Look these up:",
        'call worker_find_workers {"query":"kenji"}',
        'call worker_get_worker {"id":"w9"}',
      ].join("\n"),
    );

    expect(client.calls.map(({ name, input }) => ({ name, input }))).toEqual([
      { name: "find_workers", input: { query: "kenji" } },
      { name: "get_worker", input: { id: "w9" } },
    ]);
    expect(text).toBe(
      [
        "worker_find_workers found 2: [Kenji Watanabe](/worker/workers/w1), [Kenji Sato](/worker/workers/w2)",
        'worker_get_worker answered: {"refusal":{"reason":"not_found","message":"No such Worker among those the User can see."}}',
      ].join("\n\n"),
    );
    expect(reply).toMatchObject({ apps: ["worker"] });
    expect(warn).not.toHaveBeenCalled();
  });

  it("says it can't find what a search found none of, among those the User can see, never that there's none", async () => {
    const { ask } = setUp();

    const { text } = await ask(
      'How many Workers are called Mallory?\ncall worker_find_workers {"query":"Mallory"}',
    );

    expect(text).toBe("I can't find Mallory among those you can see.");
  });
});
