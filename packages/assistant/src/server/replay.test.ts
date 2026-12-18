import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { defineTool, notFound } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import type { FakeStep } from "./fake-model.ts";
import { defaultLimits, lastInputOf } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import type { Message } from "./store.ts";

// What the model is sent of earlier replies' lookups: their tool calls and
// results for 24 hours after they were fetched, then the replies' text alone.

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const shellUrl = "https://poc.example";
const start = new Date("2026-12-20T10:00:00.000Z");
const hours = (count: number) => new Date(start.getTime() + count * 3_600_000);

const kenjis = [
  { id: "w1", name: "Kenji Watanabe", country: "CO" },
  { id: "w2", name: "Kenji Sato", country: "JP" },
];

const workerApp = {
  tools: [
    defineTool({
      name: "find_workers",
      description: "Searches and counts Workers by name.",
      kind: "reads",
      input: z.object({ query: z.string().optional() }),
      output: z.object({
        total: z.number(),
        workers: z.array(
          z.object({ id: z.string(), name: z.string(), country: z.string() }),
        ),
      }),
      run: async () => ({ total: kenjis.length, workers: kenjis }),
    }),
    defineTool({
      name: "get_worker",
      description: "One Worker, by id.",
      kind: "reads",
      input: z.object({ id: z.string() }),
      output: z.object({ id: z.string(), name: z.string() }),
      async run({ id }) {
        return kenjis.find((worker) => worker.id === id) ?? notFound("Worker");
      },
    }),
    defineTool({
      name: "get_notes",
      description: "Notes of a given length.",
      kind: "reads",
      input: z.object({ count: z.number() }),
      output: z.object({ notes: z.string() }),
      run: async ({ count }) => ({ notes: "a".repeat(count) }),
    }),
  ],
};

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
  ],
};

/** The context the auth middleware leaves for Bob. */
function signedIn() {
  const context = new RouterContextProvider();
  context.set(sidContext, "sid-1");
  context.set(userContext, bob);
  context.set(impersonationContext, { offered: false });
  context.set(credentialContext, async (app): Promise<IssuedCredential> => ({
    kind: "credential",
    credential: `${app}-credential`,
  }));
  return context;
}

/**
 * The Assistant for one test. `steps` are the fake's for every reply: a
 * step given as a function can tell the replies apart by their request.
 */
function setUp({
  steps,
  timeoutMs,
}: {
  steps: FakeStep[];
  timeoutMs?: number;
}) {
  const model = fakeModel({ reply: steps });
  const client = fakeAppTools({ worker: workerApp, account: accountApp });
  const clock = { now: start };
  const action = repliesAction({
    store,
    model,
    limits: defaultLimits,
    now: () => clock.now,
    shellUrl,
    stopCheckEveryMs: 20,
    timeoutMs,
    tools: { apps: ["worker", "account"], client, logUnlisted: () => {} },
    logToolCall: () => {},
  });
  /** Bob's message, replied to its end: the Conversation's id. */
  async function ask(text: string, conversationId?: string) {
    const response = await action({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({
          text,
          app: "worker",
          location: "/",
          pageTitle: "Workers",
          ...(conversationId && { conversationId }),
        }),
      }),
      context: signedIn(),
    });
    expect(response.status).toBe(200);
    let id = "";
    for await (const event of parseReplyEvents(response.body!)) {
      if (event.type === "conversation") id = event.id;
    }
    return id;
  }
  /** The turns the model was last sent. */
  const sent = () => model.requests.at(-1)!.turns;
  return { ask, model, client, clock, sent };
}

/** `text` after a context line, whatever the line says, as a pattern. */
const afterContextLine = (text: string) =>
  `\\[[^\\n]*\\]\\n${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;

/** A User's turn: `text`, after its context line. */
const said = (text: string) => ({
  role: "user",
  text: expect.stringMatching(new RegExp(`^${afterContextLine(text)}$`)),
});

/** How long a test waits on the store: long, for a busy machine. */
const waiting = { timeout: 15_000, interval: 50 };

const findKenjis = { name: "worker_find_workers", input: { query: "kenji" } };

/**
 * The fake's steps for each of the User's messages, by its text: any other
 * message gets "Noted.".
 */
function scripted(byMessage: Record<string, FakeStep[]>): FakeStep[] {
  return Array.from({ length: 4 }, (_, index): FakeStep => {
    return (results, request) => {
      const asked = request.turns
        .filter((turn) => turn.role === "user" && turn.text !== "")
        .at(-1)!;
      const steps = byMessage[asked.text.split("\n").at(-1)!] ?? ["Noted."];
      const step = steps[index] ?? "Done.";
      return typeof step === "function" ? step(results, request) : step;
    };
  });
}

/** Looks the Kenjis up for the first question, and answers the second from memory. */
const kenjisThenColombia = scripted({
  "How many Kenjis?": [[findKenjis], "There are 2 Workers called Kenji."],
  "And how many of those are in Colombia?": ["One of them."],
});

/** What the model is told the search for Kenjis found. */
const twoKenjis = { result: { total: 2, workers: kenjis } };

describe("what the model is sent of earlier lookups", () => {
  it("replays a reply's tool calls and results before its text, within 24 hours of their being fetched", async () => {
    const { ask, clock, sent } = setUp({ steps: kenjisThenColombia });
    const id = await ask("How many Kenjis?");
    const [stored] = await store.toolCalls(id);

    clock.now = hours(23);
    await ask("And how many of those are in Colombia?", id);

    expect(sent()).toEqual([
      said("How many Kenjis?"),
      {
        role: "assistant",
        text: "",
        toolCalls: [
          {
            id: stored.id,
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
            id: stored.id,
            content: twoKenjis,
          },
        ],
      },
      { role: "assistant", text: "There are 2 Workers called Kenji." },
      said("And how many of those are in Colombia?"),
    ]);
  });

  it("leaves the calls and results out once they were fetched 24 hours ago, and keeps the reply's text", async () => {
    const { ask, clock, sent } = setUp({ steps: kenjisThenColombia });
    const id = await ask("How many Kenjis?");

    clock.now = hours(24);
    await ask("And how many of those are in Colombia?", id);

    expect(sent()).toEqual([
      said("How many Kenjis?"),
      { role: "assistant", text: "There are 2 Workers called Kenji." },
      said("And how many of those are in Colombia?"),
    ]);
  });

  it("keeps the results stored after the 24 hours", async () => {
    const { ask, clock } = setUp({ steps: kenjisThenColombia });
    const id = await ask("How many Kenjis?");

    clock.now = hours(48);
    await ask("And how many of those are in Colombia?", id);

    expect(await store.toolCalls(id)).toMatchObject([
      {
        tool: "find_workers",
        answer: { result: { total: 2, workers: kenjis } },
        fetched: start.toISOString(),
      },
    ]);
  });

  it("replays each of a reply's turns of calls in the order made, a refusal as it was told", async () => {
    const { ask, clock, sent } = setUp({
      steps: scripted({
        "How many Kenjis and Accounts, and who is w9?": [
          [findKenjis, { name: "account_find_accounts" }],
          [{ name: "worker_get_worker", input: { id: "w9" } }],
          "Two Kenjis, one Account, and no w9.",
        ],
      }),
    });
    const id = await ask("How many Kenjis and Accounts, and who is w9?");
    const [kenji, account, w9] = await store.toolCalls(id);

    clock.now = hours(1);
    await ask("Thanks", id);

    expect(sent()).toEqual([
      said("How many Kenjis and Accounts, and who is w9?"),
      {
        role: "assistant",
        text: "",
        toolCalls: [
          { id: kenji.id, ...findKenjis },
          { id: account.id, name: "account_find_accounts", input: {} },
        ],
      },
      {
        role: "user",
        text: "",
        toolResults: [
          { id: kenji.id, content: twoKenjis },
          { id: account.id, content: { result: { total: 1 } } },
        ],
      },
      {
        role: "assistant",
        text: "",
        toolCalls: [
          { id: w9.id, name: "worker_get_worker", input: { id: "w9" } },
        ],
      },
      {
        role: "user",
        text: "",
        toolResults: [
          {
            id: w9.id,
            content: {
              refusal: {
                reason: "not_found",
                message: "No such Worker among those the User can see.",
              },
            },
          },
        ],
      },
      { role: "assistant", text: "Two Kenjis, one Account, and no w9." },
      said("Thanks"),
    ]);
  });

  it("gives each replayed call an id of its own, though the model's ids repeat from reply to reply", async () => {
    const { ask, sent } = setUp({
      steps: scripted({
        "How many Kenjis?": [[findKenjis], "Two."],
        "Count them again": [[findKenjis], "Still two."],
      }),
    });
    const id = await ask("How many Kenjis?");
    await ask("Count them again", id);
    await ask("Thanks", id);

    const [first, second] = await store.toolCalls(id);
    expect(first.callId).toBe(second.callId);
    const ids = sent().flatMap(({ toolCalls = [] }) =>
      toolCalls.map((call) => call.id),
    );
    expect(ids).toEqual([first.id, second.id]);
    expect(first.id).not.toBe(second.id);
  });

  it("asks the App afresh for each later message's lookup, with the input the model gave, and answers each with a result", async () => {
    const findIn = (query: string) => ({
      name: "worker_find_workers",
      input: { query },
    });
    const { ask, client, model } = setUp({
      steps: scripted({
        "How many in the US?": [[findIn("us")], "Two."],
        "And in Brightside?": [
          [{ name: "account_find_accounts", input: { query: "brightside" } }],
          [findIn("brightside")],
          "Two there too.",
        ],
        "And in the UK?": [[findIn("uk")], "Two again."],
      }),
    });

    const id = await ask("How many in the US?");
    await ask("And in Brightside?", id);
    await ask("And in the UK?", id);

    // Every call reached its App, none answered by the Shell itself.
    expect(
      client.calls.map(({ app, name, input }) => ({ app, name, input })),
    ).toEqual([
      { app: "worker", name: "find_workers", input: { query: "us" } },
      { app: "account", name: "find_accounts", input: { query: "brightside" } },
      { app: "worker", name: "find_workers", input: { query: "brightside" } },
      { app: "worker", name: "find_workers", input: { query: "uk" } },
    ]);
    expect(
      (await store.toolCalls(id)).map(({ answer }) => Object.keys(answer)),
    ).toEqual([["result"], ["result"], ["result"], ["result"]]);
    // The last reply's model was told its own lookup's result, after every
    // earlier lookup replayed with its result.
    const told = model.requests
      .at(-1)!
      .turns.flatMap(({ toolResults = [] }) => toolResults)
      .map(({ content }) => content);
    expect(told).toEqual([
      twoKenjis,
      { result: { total: 1 } },
      twoKenjis,
      twoKenjis,
    ]);
  });

  it("asks an App again in a later reply though it refused the User a call in the one before, replaying that refusal as it was told", async () => {
    const { ask, client, model } = setUp({
      steps: scripted({
        "How many Kenjis?": [[findKenjis], "Two."],
        "Count them again": [[findKenjis], "You don't have access to Worker."],
        "And again": [[findKenjis], "Two, now."],
      }),
    });
    const id = await ask("How many Kenjis?");
    // The User loses their access to Worker's Tools, then gets it back.
    client.answer("worker", { kind: "not-permitted" });
    await ask("Count them again", id);
    client.answer("worker");

    await ask("And again", id);

    expect(client.calls).toHaveLength(3);
    const noAccess = { error: "The User doesn't have access to Worker." };
    expect(
      model.requests
        .at(-1)!
        .turns.flatMap(({ toolResults = [] }) => toolResults)
        .map(({ content }) => content),
    ).toEqual([twoKenjis, noAccess, twoKenjis]);
  });

  it("replays a reply's only call though its App refused the User, so the reply's own account of it stands on a call", async () => {
    const { ask, client, sent } = setUp({
      steps: scripted({
        "How many Kenjis?": [
          // Once Worker's Tools are gathered: the call itself is refused.
          () => {
            client.answer("worker", { kind: "not-permitted" });
            return [findKenjis];
          },
          "Worker refused my search.",
        ],
      }),
    });
    const id = await ask("How many Kenjis?");
    const [stored] = await store.toolCalls(id);
    client.answer("worker");

    await ask("Thanks", id);

    expect(sent()).toEqual([
      said("How many Kenjis?"),
      {
        role: "assistant",
        text: "",
        toolCalls: [{ id: stored.id, ...findKenjis }],
      },
      {
        role: "user",
        text: "",
        toolResults: [
          {
            id: stored.id,
            content: { error: "The User doesn't have access to Worker." },
          },
        ],
      },
      { role: "assistant", text: "Worker refused my search." },
      said("Thanks"),
    ]);
  });

  it("tells the model in words of a call an App refused the User, once the App's Tools aren't offered them, so the reply's own account of it still stands", async () => {
    const { ask, client, clock, model, sent } = setUp({
      steps: scripted({
        "How many Kenjis?": [
          // Once Worker's Tools are gathered: the call itself is refused.
          () => {
            client.answer("worker", { kind: "not-permitted" });
            return [findKenjis];
          },
          "Worker refused my search.",
        ],
      }),
    });
    const id = await ask("How many Kenjis?");

    // Every App's list is asked for again, and each refuses the User.
    clock.now = hours(1);
    client.answer("account", { kind: "not-permitted" });
    await ask("Thanks", id);

    expect(model.requests.at(-1)!.tools).toBeUndefined();
    expect(sent()).toEqual([
      {
        role: "user",
        text: expect.stringMatching(
          new RegExp(
            `^${afterContextLine("How many Kenjis?")}\\n\\n\\[You asked Worker then and were told: The User doesn't have access to Worker\\.\\]$`,
          ),
        ),
      },
      { role: "assistant", text: "Worker refused my search." },
      {
        role: "user",
        text: expect.stringMatching(
          new RegExp(
            `^\\[The User doesn't have access to Worker\\.\\]\\n\\[The User doesn't have access to Account\\.\\]\\n${afterContextLine("Thanks")}$`,
          ),
        ),
      },
    ]);
  });

  it("replays tool calls and results only, never thinking", async () => {
    const { ask, sent } = setUp({ steps: kenjisThenColombia });
    const id = await ask("How many Kenjis?");
    await ask("And how many of those are in Colombia?", id);

    const kept = new Set(sent().flatMap((turn) => Object.keys(turn)));
    expect([...kept].sort()).toEqual([
      "role",
      "text",
      "toolCalls",
      "toolResults",
    ]);
  });

  it("leaves out a call to a Tool the model is no longer offered", async () => {
    const { ask, client, clock, sent } = setUp({
      steps: scripted({
        "How many Kenjis and Accounts?": [
          [findKenjis, { name: "account_find_accounts" }],
          "Two Kenjis and one Account.",
        ],
      }),
    });
    const id = await ask("How many Kenjis and Accounts?");
    const [kenji] = await store.toolCalls(id);

    // Account's list is asked for again, and now offers nothing.
    clock.now = hours(1);
    client.listing("account", []);
    await ask("Thanks", id);

    expect(sent()).toEqual([
      said("How many Kenjis and Accounts?"),
      {
        role: "assistant",
        text: "",
        toolCalls: [{ id: kenji.id, ...findKenjis }],
      },
      {
        role: "user",
        text: "",
        toolResults: [{ id: kenji.id, content: twoKenjis }],
      },
      { role: "assistant", text: "Two Kenjis and one Account." },
      said("Thanks"),
    ]);
  });

  it("leaves out a call whose result was too much to read, which was never stored", async () => {
    const { ask, sent } = setUp({
      steps: scripted({
        "How many Kenjis, and what do the notes say?": [
          [findKenjis, { name: "worker_get_notes", input: { count: 20_000 } }],
          "Two Kenjis, and the notes are too long.",
        ],
      }),
    });
    const id = await ask("How many Kenjis, and what do the notes say?");
    const stored = await store.toolCalls(id);
    expect(stored).toMatchObject([{ tool: "find_workers" }]);

    await ask("Thanks", id);

    expect(sent().flatMap((turn) => turn.toolCalls ?? [])).toEqual([
      { id: stored[0].id, ...findKenjis },
    ]);
    expect(sent().flatMap((turn) => turn.toolResults ?? [])).toEqual([
      { id: stored[0].id, content: twoKenjis },
    ]);
  });
});

describe("what the model is sent of a reply that didn't end complete", () => {
  /** The User's two messages as one turn, the reply between them left out. */
  const joined = (first: string, second: string) => [
    {
      role: "user",
      text: expect.stringMatching(
        new RegExp(
          `^${afterContextLine(first)}\\n\\n${afterContextLine(second)}$`,
        ),
      ),
    },
  ];

  it("leaves a failed reply's calls out with the reply", async () => {
    const failure = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ask, sent } = setUp({
      steps: scripted({
        "How many Kenjis?": [
          [findKenjis],
          () => {
            throw new Error("The model failed");
          },
        ],
      }),
    });
    const id = await ask("How many Kenjis?");
    failure.mockRestore();
    expect(await store.messages(id)).toMatchObject([
      {},
      { endReason: "failed" },
    ]);
    expect(await store.toolCalls(id)).toHaveLength(1);

    await ask("Are you there?", id);

    expect(sent()).toEqual(joined("How many Kenjis?", "Are you there?"));
  });

  it("leaves a timed-out reply's calls out with the reply", async () => {
    const { ask, model, sent } = setUp({
      timeoutMs: 400,
      steps: scripted({
        "How many Kenjis?": [
          { text: "Let me look.", calls: [findKenjis] },
          () => {
            model.hold();
            return "Never said.";
          },
        ],
      }),
    });
    const id = await ask("How many Kenjis?");
    model.release();
    expect(await store.messages(id)).toMatchObject([
      {},
      { text: "Let me look.", endReason: "timed out" },
    ]);
    expect(await store.toolCalls(id)).toHaveLength(1);

    await ask("Are you there?", id);

    expect(sent()).toEqual(joined("How many Kenjis?", "Are you there?"));
  });

  it("leaves an empty reply's calls out with the reply", async () => {
    const { ask, sent } = setUp({
      steps: scripted({ "How many Kenjis?": [[findKenjis], ""] }),
    });
    const id = await ask("How many Kenjis?");
    expect(await store.messages(id)).toMatchObject([
      {},
      { text: "", endReason: "complete" },
    ]);
    expect(await store.toolCalls(id)).toHaveLength(1);

    await ask("Are you there?", id);

    expect(sent()).toEqual(joined("How many Kenjis?", "Are you there?"));
  });

  it("replays only the calls of a stopped reply that got a result", async () => {
    const { ask, client, clock, sent } = setUp({
      steps: scripted({
        "How many Kenjis, and who is w1?": [
          { text: "Let me look.", calls: [findKenjis] },
          [
            { name: "worker_get_worker", input: { id: "w1" } },
            { name: "account_find_accounts" },
          ],
        ],
      }),
    });
    const id = await ask("Hello");
    // Account is silent from here on, so its call is still out when Bob stops.
    client.answer("account", "never");
    const asking = ask("How many Kenjis, and who is w1?", id);
    await vi.waitFor(
      async () => expect(await store.toolCalls(id)).toHaveLength(2),
      waiting,
    );
    await store.stopReply(bob.id, clock.now);
    await asking;
    expect((await store.messages(id)).at(-1)).toMatchObject({
      text: "Let me look.",
      endReason: "stopped",
    });
    // The call Stop cut off is stored too, as one the App didn't answer.
    await vi.waitFor(
      async () =>
        expect(await store.toolCalls(id)).toMatchObject([
          { tool: "find_workers" },
          { tool: "get_worker" },
          { tool: "find_accounts", answer: { unanswered: "unavailable" } },
        ]),
      waiting,
    );
    const [kenji, w1] = await store.toolCalls(id);

    client.answer("account");
    await ask("Thanks", id);

    expect(sent()).toEqual([
      said("Hello"),
      { role: "assistant", text: "Noted." },
      said("How many Kenjis, and who is w1?"),
      {
        role: "assistant",
        text: "",
        toolCalls: [{ id: kenji.id, ...findKenjis }],
      },
      {
        role: "user",
        text: "",
        toolResults: [{ id: kenji.id, content: twoKenjis }],
      },
      {
        role: "assistant",
        text: "",
        toolCalls: [
          { id: w1.id, name: "worker_get_worker", input: { id: "w1" } },
        ],
      },
      {
        role: "user",
        text: "",
        toolResults: [
          {
            id: w1.id,
            content: { result: { id: "w1", name: "Kenji Watanabe" } },
          },
        ],
      },
      { role: "assistant", text: "Let me look." },
      said("Thanks"),
    ]);
  });

  it("tells the model again that an App didn't answer, in a reply that ended complete", async () => {
    const { ask, client, sent } = setUp({
      steps: scripted({
        "How many Accounts?": [
          [{ name: "account_find_accounts" }],
          "Account isn't answering.",
        ],
      }),
    });
    const id = await ask("Hello");
    client.answer("account", { kind: "unavailable", why: "network" });
    await ask("How many Accounts?", id);
    const [account] = await store.toolCalls(id);

    client.answer("account");
    await ask("Thanks", id);

    expect(sent().flatMap((turn) => turn.toolResults ?? [])).toEqual([
      {
        id: account.id,
        content: { error: "Account isn't answering just now." },
      },
    ]);
  });
});

describe("the estimate of a reply cut short after earlier lookups", () => {
  const failing = () => {
    throw new Error("The model failed");
  };
  const inputOf = (message: Message | undefined) =>
    message?.role === "assistant" ? lastInputOf(message) : Number.NaN;

  it("adds nothing for lookups the last reply's model calls read: its input counted them", async () => {
    const failure = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ask } = setUp({
      steps: scripted({
        "How many Kenjis?": [[findKenjis], "There are 2 Workers called Kenji."],
        Thanks: [failing],
      }),
    });
    const id = await ask("How many Kenjis?");
    const known = inputOf((await store.messages(id)).at(-1));

    await ask("Thanks", id);
    failure.mockRestore();

    const reply = (await store.messages(id)).at(-1);
    expect(reply).toMatchObject({ endReason: "failed", usageEstimated: true });
    // The last reply's count, and the text since: about 25 tokens.
    expect(inputOf(reply)).toBeGreaterThan(known);
    expect(inputOf(reply)).toBeLessThan(known + 40);
  });

  it("adds the replayed turn a reply Stopped while its Tools ran never sent the model", async () => {
    const failure = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ask, client, clock } = setUp({
      steps: scripted({
        "How many Kenjis, and who is w1?": [
          { text: "Let me look.", calls: [findKenjis] },
          [
            { name: "worker_get_worker", input: { id: "w1" } },
            { name: "account_find_accounts" },
          ],
        ],
        Bye: [failing],
      }),
    });
    const id = await ask("Hello");
    client.answer("account", "never");
    const asking = ask("How many Kenjis, and who is w1?", id);
    await vi.waitFor(
      async () => expect(await store.toolCalls(id)).toHaveLength(2),
      waiting,
    );
    await store.stopReply(bob.id, clock.now);
    await asking;
    await vi.waitFor(
      async () => expect(await store.toolCalls(id)).toHaveLength(3),
      waiting,
    );
    const stopped = (await store.messages(id)).at(-1);
    expect(stopped).toMatchObject({ endReason: "stopped" });
    expect(stopped).not.toHaveProperty("usageEstimated");
    client.answer("account");
    const [, w1] = await store.toolCalls(id);
    // The turn no model call read, as it's replayed.
    const unread = [
      {
        role: "assistant",
        text: "",
        toolCalls: [
          { id: w1.id, name: "worker_get_worker", input: { id: "w1" } },
        ],
      },
      {
        role: "user",
        text: "",
        toolResults: [
          {
            id: w1.id,
            content: { result: { id: "w1", name: "Kenji Watanabe" } },
          },
        ],
      },
    ];
    const unreadTokens = Math.ceil(JSON.stringify(unread).length / 2);
    expect(unreadTokens).toBeGreaterThan(80);

    await ask("Bye", id);
    failure.mockRestore();

    const reply = (await store.messages(id)).at(-1);
    expect(reply).toMatchObject({ endReason: "failed", usageEstimated: true });
    // The stopped reply's count, that turn at 2 characters a token, and the
    // text since: never the turn the stopped reply's second call read.
    const added = inputOf(reply) - inputOf(stopped);
    expect(added).toBeGreaterThanOrEqual(unreadTokens);
    expect(added).toBeLessThan(unreadTokens + 40);
  });
});
