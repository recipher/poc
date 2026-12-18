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

import type { ConversationDetail, ConversationList } from "../index.ts";
import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader, conversationsLoader } from "./conversations.ts";
import type { FakeStep, FakeToolCall } from "./fake-model.ts";
import { costOf, defaultLimits, type Limits } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import type { AssistantMessage, Usage } from "./store.ts";

// What bounds a reply, however it's asked: the scripted fake model asks for
// Tools, and `@poc/tools`' in-memory stand-in serves them, with no HTTP.

const { store, ready } = localTable();
beforeAll(() => ready);

const shellUrl = "https://poc.example";
const start = new Date("2026-12-20T10:00:00.000Z");

const couldNotFinish =
  "I couldn't finish looking that up. Try asking for less at once.";
const dailyLimitReached =
  "You've reached today's limit, so I couldn't finish this. It resets at midnight UTC.";

const tokens = (usage: Partial<Usage>): Usage => ({
  input: 0,
  output: 0,
  cacheWrite: 0,
  cacheRead: 0,
  ...usage,
});

/** Worker's stand-in: a count, a Worker nobody can find, and a long text. */
const workerApp = {
  tools: [
    defineTool({
      name: "find_workers",
      description: "Counts Workers by name.",
      kind: "reads",
      input: z.object({ query: z.string().optional() }),
      output: z.object({ total: z.number() }),
      run: async () => ({ total: 2 }),
    }),
    defineTool({
      name: "get_worker",
      description: "One Worker, by id.",
      kind: "reads",
      input: z.object({ id: z.string() }),
      output: z.object({ id: z.string() }),
      run: async () => notFound("Worker"),
    }),
    defineTool({
      name: "get_notes",
      description: "A Worker's notes, as many of `letter` as asked.",
      kind: "reads",
      input: z.object({ letter: z.string(), count: z.number() }),
      output: z.object({ notes: z.string() }),
      run: async ({ letter, count }) => ({ notes: letter.repeat(count) }),
    }),
  ],
};

const find = (query: string): FakeToolCall => ({
  name: "worker_find_workers",
  input: { query },
});
const finds = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => find(`name ${from + index}`));

let users = 0;

/** The routes for a User of their own, so each test has its own Daily limit. */
function setUp({
  steps,
  limits = defaultLimits,
  timeoutMs,
  usage,
}: {
  steps: FakeStep[];
  limits?: Limits;
  timeoutMs?: number;
  usage?: Usage;
}) {
  const user = { id: `auth0|bounded-${++users}`, name: "Bob", email: "b@b.co" };
  const model = fakeModel({ reply: steps, usage });
  const client = fakeAppTools({ worker: workerApp });
  const options = { store, limits, now: () => start };
  const action = repliesAction({
    ...options,
    model,
    shellUrl,
    timeoutMs,
    stopCheckEveryMs: 10_000,
    tools: { apps: ["worker"], client },
    logToolCall: () => {},
  });

  function signedIn() {
    const context = new RouterContextProvider();
    context.set(sidContext, "sid-1");
    context.set(userContext, user);
    context.set(impersonationContext, { offered: false });
    context.set(credentialContext, async (app): Promise<IssuedCredential> => ({
      kind: "credential",
      credential: `${app}-credential`,
    }));
    return context;
  }

  const send = (text: string, conversationId?: string) =>
    action({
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

  /** The User's message, replied to its end: the stream and what's kept. */
  async function ask(text: string, conversationId?: string) {
    const response = await send(text, conversationId);
    expect(response.status).toBe(200);
    const events: ReplyEvent[] = [];
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
    }
    const { id } = events[0] as { id: string };
    return {
      id,
      events,
      end: events.at(-1),
      text: events
        .flatMap((event) => (event.type === "text" ? [event.text] : []))
        .join(""),
      reply: (await store.messages(id)).at(-1) as AssistantMessage,
      toolCalls: await store.toolCalls(id),
    };
  }

  return {
    ask,
    send,
    model,
    client,
    /** What the model was told of each call it made in model call `turn`. */
    told: (turn: number) =>
      model.requests[turn + 1].turns
        .at(-1)!
        .toolResults!.map(({ content }) => content),
    /** The Conversation as the panel reads it. */
    async shown(id: string) {
      const response = await conversationLoader(options)({
        request: new Request(`${shellUrl}/assistant/conversations/${id}`),
        context: signedIn(),
        params: { id },
      });
      return (await response.json()) as ConversationDetail;
    },
    async dailyLimit() {
      const response = await conversationsLoader(options)({
        request: new Request(`${shellUrl}/assistant/conversations`),
        context: signedIn(),
        params: {},
      });
      return ((await response.json()) as ConversationList).dailyLimit;
    },
    spent: () => store.dailySpend(user.id, "2026-12-20"),
  };
}

describe("the cap of 10 tool calls a reply", () => {
  it("runs the first 10 of a turn's calls and refuses the rest itself, as the reply's limit, then lets the model answer", async () => {
    const { ask, client, model, told } = setUp({
      steps: [finds(12), "I checked 10 of the 12 names."],
    });

    const { text, end, toolCalls } = await ask("How many of each name?");

    expect(client.calls).toHaveLength(10);
    expect(toolCalls).toHaveLength(10);
    const answers = told(0);
    expect(answers).toHaveLength(12);
    for (const answer of answers.slice(0, 10)) {
      expect(answer).toEqual({ result: { total: 2 } });
    }
    for (const answer of answers.slice(10)) {
      expect(answer).toEqual({
        error: expect.stringMatching(/reply's limit.*not the App's/),
      });
    }
    expect(model.requests).toHaveLength(2);
    expect(text).toBe("I checked 10 of the 12 names.");
    expect(end).toEqual({ type: "end", reason: "complete", apps: ["worker"] });
  });

  it("counts a refused try as one, and ends with a fixed sentence when the model asks again past the cap", async () => {
    const missing: FakeToolCall = {
      name: "worker_get_worker",
      input: { id: "nobody" },
    };
    const { ask, client, model, told } = setUp({
      steps: [
        // 6 tries, one refused by the App and one for a Tool never offered.
        [...finds(4), missing, { name: "worker_no_such_tool" }],
        { text: "Looking further.", calls: finds(6, 4) },
        finds(1, 10),
        "Never reached.",
      ],
    });

    const { text, end, reply } = await ask("How many of each name?");

    // The second turn had 4 left of the 10.
    expect(told(1).slice(0, 4)).toEqual(
      Array(4).fill({ result: { total: 2 } }),
    );
    expect(told(1).slice(4)).toEqual(
      Array(2).fill({ error: expect.stringContaining("reply's limit") }),
    );
    expect(client.calls).toHaveLength(9);
    // One more model call, and no other once it asks for a Tool again.
    expect(model.requests).toHaveLength(3);
    expect(text).toBe(`Looking further.\n\n${couldNotFinish}`);
    expect(reply).toMatchObject({ text, endReason: "complete" });
    expect(end).toMatchObject({ type: "end", reason: "complete" });
  });

  it("gives the model one more call when it asks again having used exactly 10", async () => {
    const { ask, client, model, told } = setUp({
      steps: [finds(10), finds(1, 10), "That's the 10 I could check."],
    });

    const { text } = await ask("How many of each name?");

    expect(client.calls).toHaveLength(10);
    expect(told(1)).toEqual([
      { error: expect.stringContaining("reply's limit") },
    ]);
    expect(model.requests).toHaveLength(3);
    expect(text).toBe("That's the 10 I could check.");
  });
});

describe("the 16 KB a result may be", () => {
  const notes = (letter: string, count: number): FakeToolCall => ({
    name: "worker_get_notes",
    input: { letter, count },
  });

  it("refuses a larger result to the model as too much, measured in bytes, and doesn't store it", async () => {
    // 9,000 characters, and 18,000 bytes.
    const { ask, told } = setUp({
      steps: [[notes("é", 9_000)], "I'll need a narrower question."],
    });

    const { text, end, toolCalls } = await ask("What do the notes say?");

    expect(told(0)).toEqual([
      { error: expect.stringMatching(/too much.*narrow it down/i) },
    ]);
    expect(JSON.stringify(told(0))).not.toContain("éé");
    expect(toolCalls).toEqual([]);
    expect(text).toBe("I'll need a narrower question.");
    expect(end).toMatchObject({ type: "end", reason: "complete" });
  });

  it("hands on a result of up to 16 KB, with no total for a reply", async () => {
    // {"notes":"…"} is 12 bytes around its text.
    const full = 16 * 1024 - 12;
    const { ask, told } = setUp({
      steps: [
        [notes("a", full), notes("b", full), notes("c", full + 1)],
        "Read them.",
      ],
    });

    const { toolCalls } = await ask("What do the notes say?");

    expect(told(0)).toEqual([
      { result: { notes: "a".repeat(full) } },
      { result: { notes: "b".repeat(full) } },
      { error: expect.stringMatching(/too much/i) },
    ]);
    expect(toolCalls).toHaveLength(2);
  });
});

describe("the Daily limit inside a reply", () => {
  // On the fake, priced as Haiku, 50,000 input tokens are $0.0055.
  const usage = tokens({ input: 50_000 });
  const limits = { ...defaultLimits, dailyLimit: 0.008 };

  it("makes no further call once the day's spend reaches it, and says so after the text already streamed", async () => {
    const { ask, send, client, model, dailyLimit, spent } = setUp({
      usage,
      limits,
      steps: [
        finds(1),
        { text: "There are 2 so far.", calls: finds(1, 1) },
        "Never reached.",
      ],
    });

    const { text, end, reply } = await ask("How many of each name?");

    expect(model.requests).toHaveLength(2);
    expect(client.calls).toHaveLength(1);
    expect(text).toBe(`There are 2 so far.\n\n${dailyLimitReached}`);
    expect(reply).toMatchObject({ text, endReason: "complete" });
    expect(end).toMatchObject({ type: "end", reason: "complete" });

    // The panel's usual Daily limit state follows from the same count.
    expect(await spent()).toBeCloseTo(0.011, 10);
    expect((await dailyLimit()).percentUsed).toBe(100);
    expect((await send("And again?")).status).toBe(429);
  });

  it("lets a reply that needs no further call finish, though it passes the limit", async () => {
    const { ask, model } = setUp({
      usage,
      limits,
      steps: [finds(1), "There are 2."],
    });

    const { text } = await ask("How many?");

    expect(model.requests).toHaveLength(2);
    expect(text).toBe("There are 2.");
  });
});

describe("the Conversation cap inside a reply", () => {
  const limits = { ...defaultLimits, conversationCap: 1_000 };

  it("is read from the input of the reply's last model call, never the sum", async () => {
    const { ask, send, shown } = setUp({
      limits,
      usage: tokens({ input: 200, cacheRead: 400 }),
      steps: [finds(1), "There are 2.", "And still 2."],
    });

    // Two model calls of 600 input tokens each: 1,200 in all.
    const { id, reply } = await ask("How many?");

    expect(reply.usage).toMatchObject({ input: 400, cacheRead: 800 });
    expect((await shown(id)).full).toBe(false);
    expect((await send("Still?", id)).status).toBe(200);
  });

  it("fills the Conversation when the last model call's input reaches it", async () => {
    const { ask, send, shown } = setUp({
      limits,
      steps: [
        { calls: finds(1), usage: tokens({ input: 300 }) },
        { text: "There are 2.", usage: tokens({ input: 1_000 }) },
      ],
    });

    const { id } = await ask("How many?");

    expect((await shown(id)).full).toBe(true);
    expect((await send("Still?", id)).status).toBe(409);
  });

  it("ends the reply with the fixed sentence when a model call that asks for a Tool reaches it", async () => {
    const { ask, client, model } = setUp({
      limits,
      steps: [
        { calls: finds(1), usage: tokens({ input: 300 }) },
        {
          text: "One more.",
          calls: finds(1, 1),
          usage: tokens({ input: 1_000 }),
        },
        "Never reached.",
      ],
    });

    const { text, end } = await ask("How many?");

    expect(model.requests).toHaveLength(2);
    expect(client.calls).toHaveLength(1);
    expect(text).toBe(`One more.\n\n${couldNotFinish}`);
    expect(end).toMatchObject({ type: "end", reason: "complete" });
  });
});

describe("a model call that runs out of length", () => {
  it("ends the reply complete, marked as cut short, when cut off mid-text", async () => {
    const { ask, shown } = setUp({
      steps: [{ text: "The Workers are Kenji and", cutOff: "mid-text" }],
    });

    const { id, end, reply } = await ask("Who are the Workers?");

    expect(end).toEqual({ type: "end", reason: "complete", cutOff: true });
    expect(reply).toMatchObject({
      text: "The Workers are Kenji and",
      endReason: "complete",
      cutOff: true,
    });
    expect((await shown(id)).messages.at(-1)).toMatchObject({
      endReason: "complete",
      cutOff: true,
    });
  });

  it("doesn't mark a reply that ended by itself", async () => {
    const { ask } = setUp({ steps: ["Kenji and Aiko."] });

    const { end, reply } = await ask("Who are the Workers?");

    expect(end).toEqual({ type: "end", reason: "complete" });
    expect(reply).not.toHaveProperty("cutOff");
  });

  it("fails the reply, for Try again, when cut off or malformed mid-tool-call, charging what the call really used", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ask, client, model, spent } = setUp({
      steps: [
        {
          text: "Let me look.",
          calls: finds(1),
          cutOff: "mid-tool-call",
          usage: tokens({ input: 1_000, output: 4_096 }),
        },
      ],
    });

    const { end, reply } = await ask("How many?");
    error.mockRestore();

    expect(end).toEqual({ type: "end", reason: "failed" });
    expect(reply).toMatchObject({
      text: "Let me look.",
      endReason: "failed",
      usage: tokens({ input: 1_000, output: 4_096 }),
    });
    expect(reply).not.toHaveProperty("usageEstimated");
    expect(client.calls).toEqual([]);
    expect(model.requests).toHaveLength(1);
    expect(await spent()).toBeCloseTo((1_000 * 0.11 + 4_096 * 0.55) / 1e6, 12);
  });
});

describe("a reply cut short between its model calls", () => {
  it("is charged the real usage of each finished model call, with an estimate only for the one in flight", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const first = tokens({ input: 2_000, output: 30 });
    const { ask, model } = setUp({
      steps: [
        () => {
          // The model call after this one fails after 3 deltas.
          model.fail(3);
          return { calls: finds(1), usage: first };
        },
        "one two three four five six seven eight nine ten",
      ],
    });

    const { end, reply, text } = await ask("How many?");
    error.mockRestore();

    expect(end).toMatchObject({ type: "end", reason: "failed" });
    expect(text).toBe("one two three ");
    expect(reply.usageEstimated).toBe(true);
    // The first call's own count, then a guess at the second's: what the
    // first read and wrote, and the result it was sent, about 30 tokens.
    expect(reply.usage.input).toBeGreaterThanOrEqual(2_000 + 2_030 + 20);
    expect(reply.usage.input).toBeLessThan(2_000 + 2_030 + 40);
    // 14 characters arrived: 4 tokens.
    expect(reply.usage.output).toBe(30 + 4);
  });

  it("cuts the reply off at 90% of the timeout while a Tool is still running, charging only the calls that finished", async () => {
    const first = tokens({ input: 2_000, output: 30 });
    const { ask, client, model } = setUp({
      timeoutMs: 1_000,
      steps: [
        () => {
          // Worker listed its Tools, and is silent from here on.
          client.answer("worker", "never");
          return { calls: finds(1), usage: first };
        },
        "Never reached.",
      ],
    });

    const { end, reply } = await ask("How many?");

    expect(end).toMatchObject({ type: "end", reason: "timed out" });
    expect(model.requests).toHaveLength(1);
    expect(reply.usage).toEqual(first);
    expect(reply).not.toHaveProperty("usageEstimated");
  });
});

describe("thinking", () => {
  it("goes back to the model complete within a reply, and is never stored", async () => {
    const thinking = [
      { reasoningContent: { reasoningText: { text: "", signature: "sig-1" } } },
    ];
    const { ask, model } = setUp({
      steps: [{ thinking, calls: finds(1) }, "There are 2.", "Still 2."],
    });

    const { id, reply, toolCalls } = await ask("How many?");

    expect(model.requests[1].turns.at(-2)).toMatchObject({
      role: "assistant",
      thinking,
    });
    expect(JSON.stringify([reply, toolCalls])).not.toContain("sig-1");

    // The next reply's history has none of it.
    await ask("Still?", id);
    expect(JSON.stringify(model.requests[2].turns)).not.toContain("sig-1");
  });
});

describe("the price table", () => {
  it("charges Haiku five times for a single model call whose input passes 100,000 tokens", () => {
    const usage = tokens({ input: 1, cacheRead: 100_000, output: 1_000 });
    // (1 × 0.11 + 100,000 × 0.011 + 1,000 × 0.55) / 1,000,000, five times.
    expect(costOf("eu.anthropic.claude-haiku-5-5", usage)).toBeCloseTo(
      0.00825055,
      10,
    );
  });

  it("charges Haiku the standard rate at 100,000 input tokens, and Sonnet at any", () => {
    expect(
      costOf("claude-haiku-5-5", tokens({ cacheWrite: 100_000 })),
    ).toBeCloseTo(0.01375, 10);
    expect(costOf("claude-sonnet-5-5", tokens({ input: 200_000 }))).toBeCloseTo(
      0.44,
      10,
    );
  });

  it("prices each model call of a reply by its own input, not the reply's sum", async () => {
    const { ask, spent } = setUp({
      usage: tokens({ input: 60_000 }),
      steps: [finds(1), "There are 2."],
    });

    await ask("How many?");

    // Two calls of 60,000: 120,000 at the standard $0.11 a million.
    expect(await spent()).toBeCloseTo(0.0132, 10);
  });
});
