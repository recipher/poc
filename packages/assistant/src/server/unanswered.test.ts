import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { defineTool, notFound, type ToolCallLog } from "@poc/tools";
import type { NotAnswered } from "@poc/tools/client";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { ConversationDetail } from "../index.ts";
import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import type { Turn } from "./model.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";
import type { AssistantMessage } from "./store.ts";
import type { ToolListLog } from "./tools.ts";

// What a reply comes to when an App is slow, down, in Maintenance or
// refuses: the scripted fake model asks for Tools, and `@poc/tools`'
// in-memory stand-in is made to stop answering.

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const shellUrl = "https://poc.example";
const start = new Date("2026-12-20T10:00:00.000Z");

/** Worker's stand-in: a count of Workers, and one Worker by id. */
const workerApp = {
  tools: [
    defineTool({
      name: "find_workers",
      description: "Searches and counts Workers by name.",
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
  ],
};

/** How long Account's stand-in takes to answer, in ms. */
let accountTakesMs = 0;
afterEach(() => {
  accountTakesMs = 0;
});

/** Account's stand-in. */
const accountApp = {
  tools: [
    defineTool({
      name: "find_accounts",
      description: "Searches and counts Accounts by name.",
      kind: "reads",
      input: z.object({ query: z.string().optional() }),
      output: z.object({ total: z.number() }),
      run: async () => {
        if (accountTakesMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, accountTakesMs));
        }
        return { total: 1 };
      },
    }),
  ],
};

const findWorkers = { name: "worker_find_workers", input: {} };
const findAccounts = { name: "account_find_accounts", input: {} };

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

function post(body: { text: string; conversationId?: string; retry?: true }) {
  return new Request(`${shellUrl}/assistant/replies`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: shellUrl },
    body: JSON.stringify({
      app: "worker",
      location: "/",
      pageTitle: "Workers",
      ...body,
    }),
  });
}

type Logged = ToolCallLog & { level: string };

function setUp({
  steps,
  toolCallWaitMs,
  listWaitMs,
  now = () => start,
}: {
  steps?: FakeStep[];
  toolCallWaitMs?: number;
  listWaitMs?: number;
  now?: () => Date;
} = {}) {
  const model = fakeModel(steps && { reply: steps });
  const client = fakeAppTools({ worker: workerApp, account: accountApp });
  const logged: Logged[] = [];
  const unlisted: ToolListLog[] = [];
  const options = { store, limits: defaultLimits, now, shellUrl };
  const action = repliesAction({
    ...options,
    model,
    tools: {
      apps: ["worker", "account"],
      client,
      waitMs: listWaitMs,
      log: () => {},
      logUnlisted: (entry) => unlisted.push(entry),
    },
    toolCallWaitMs,
    logToolCall: (entry, level) => logged.push({ ...entry, level }),
  });
  const loader = conversationLoader(options);

  /** Bob's message, or his Try again, to the reply's end. */
  async function send(body: Parameters<typeof post>[0]) {
    const response = await action({ request: post(body), context: signedIn() });
    if (response.status !== 200) {
      return { status: response.status } as never;
    }
    const events: ReplyEvent[] = [];
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
    }
    const { id } = events[0] as { id: string };
    const messages = await store.messages(id);
    return {
      status: 200,
      id,
      end: events.at(-1),
      text: events
        .flatMap((event) => (event.type === "text" ? [event.text] : []))
        .join(""),
      reply: messages.at(-1) as AssistantMessage,
      messages,
      toolCalls: await store.toolCalls(id),
    };
  }
  const ask = (text: string, conversationId?: string) =>
    send({ text, ...(conversationId && { conversationId }) });
  const tryAgain = (text: string, conversationId: string) =>
    send({ text, conversationId, retry: true });
  /** The Conversation as the panel loads it. */
  async function load(id: string) {
    const response = await loader({
      request: new Request(`${shellUrl}/assistant/conversations/${id}`),
      context: signedIn(),
      params: { id },
    });
    return (await response.json()) as ConversationDetail;
  }
  /** What the model was told of the tool calls before its call `index`. */
  const toldBefore = (index: number) =>
    model.requests[index].turns
      .at(-1)!
      .toolResults!.map(({ content }) => content);
  return { ask, tryAgain, load, model, client, logged, unlisted, toldBefore };
}

const down: NotAnswered = { kind: "unavailable", why: "status", status: 500 };

/** What was said in `turns`, without the turns that only look things up. */
const said = (turns: Turn[]) =>
  turns.filter(({ text }) => text !== "").map(({ role, text }) => [role, text]);

/** What the model was told of each tool call in `turns`, oldest first. */
const toldIn = (turns: Turn[]) =>
  turns.flatMap(({ toolResults = [] }) =>
    toolResults.map(({ content }) => content),
  );

describe("a tool call an App doesn't answer", () => {
  it("is given up on after the wait, and the model told the App isn't answering", async () => {
    const { ask, client, toldBefore } = setUp({
      steps: [
        () => {
          client.answer("worker", "never");
          return [findWorkers];
        },
        "I couldn't check Worker.",
      ],
      toolCallWaitMs: 30,
    });

    const { text, end, reply } = await ask("How many Workers?");

    expect(toldBefore(1)).toEqual([
      { error: "Worker isn't answering just now." },
    ]);
    expect(text).toBe("I couldn't check Worker.");
    expect(end).toEqual({
      type: "end",
      reason: "complete",
      unanswered: [{ app: "worker" }],
    });
    expect(reply).toMatchObject({
      endReason: "complete",
      unanswered: [{ app: "worker" }],
    });
  });

  it.each<[string, NotAnswered, string]>([
    [
      "in Maintenance",
      { kind: "maintenance" },
      "Worker is down for maintenance.",
    ],
    ["answering 500", down, "Worker isn't answering just now."],
    [
      "unreachable",
      { kind: "unavailable", why: "network" },
      "Worker isn't answering just now.",
    ],
    [
      "answering what can't be read",
      { kind: "unavailable", why: "unreadable" },
      "Worker isn't answering just now.",
    ],
    [
      "answering 403",
      { kind: "not-permitted" },
      "The User doesn't have access to Worker.",
    ],
    [
      "answering 404",
      { kind: "no-such-tool" },
      "That tool is no longer offered.",
    ],
  ])(
    "tells the model the Shell's own sentence for an App %s",
    async (_, as, sentence) => {
      const { ask, client, toldBefore } = setUp({
        steps: [
          () => {
            client.answer("worker", as);
            return [findWorkers];
          },
          "Done.",
        ],
      });

      const { reply } = await ask("How many Workers?");

      expect(toldBefore(1)).toEqual([{ error: sentence }]);
      expect(reply.endReason).toBe("complete");
    },
  );

  it.each<[string, NotAnswered]>([
    ["didn't answer", down],
    ["is in Maintenance", { kind: "maintenance" }],
    ["answered 403", { kind: "not-permitted" }],
  ])(
    "answers every later call to an App that %s itself, without asking it again in that reply",
    async (_, as) => {
      const { ask, client, toldBefore } = setUp({
        steps: [
          () => {
            client.answer("worker", as);
            return [findWorkers];
          },
          () => {
            client.answer("worker");
            return [findWorkers, findAccounts];
          },
          "Done.",
        ],
      });

      await ask("How many Workers and Accounts?");

      expect(client.calls.map(({ app }) => app)).toEqual(["worker", "account"]);
      const [first] = toldBefore(1);
      expect(toldBefore(2)).toEqual([first, { result: { total: 1 } }]);
    },
  );

  it("asks an App again in the same reply after a 404 or a refusal", async () => {
    const { ask, client } = setUp({
      steps: [
        [
          { name: "worker_get_worker", input: { id: "w9" } },
          { name: "worker_gone", input: {} },
        ],
        [findWorkers],
        "Done.",
      ],
    });
    client.listing("worker", [
      {
        name: "find_workers",
        description: "Counts.",
        input: { type: "object" },
        kind: "reads",
      },
      {
        name: "get_worker",
        description: "One.",
        input: { type: "object" },
        kind: "reads",
      },
      {
        name: "gone",
        description: "Gone.",
        input: { type: "object" },
        kind: "reads",
      },
    ]);

    const { reply } = await ask("Who is w9?");

    expect(client.calls.map(({ name }) => name)).toEqual([
      "get_worker",
      "gone",
      "find_workers",
    ]);
    expect(reply).not.toHaveProperty("unanswered");
  });
});

describe("what a reply keeps of the Apps that didn't answer", () => {
  it("stores which didn't answer and which were in Maintenance, and names only those that answered as its Apps", async () => {
    const { ask, client, load } = setUp({
      steps: [
        () => {
          client.answer("worker", { kind: "maintenance" });
          return [findWorkers, findAccounts];
        },
        "One Account. Worker is down.",
      ],
    });

    const { id, end, reply } = await ask("How many Workers and Accounts?");

    expect(reply).toMatchObject({
      endReason: "complete",
      apps: ["account"],
      unanswered: [{ app: "worker", maintenance: true }],
    });
    expect(end).toEqual({
      type: "end",
      reason: "complete",
      apps: ["account"],
      unanswered: [{ app: "worker", maintenance: true }],
    });
    expect((await load(id)).messages.at(-1)).toMatchObject({
      apps: ["account"],
      unanswered: [{ app: "worker", maintenance: true }],
    });
  });

  it("names no Apps when none answered", async () => {
    const { ask, client } = setUp({
      steps: [
        () => {
          client.answer("worker", down);
          return [findWorkers];
        },
        "I couldn't check.",
      ],
    });

    const { reply, end } = await ask("How many Workers?");

    expect(reply).not.toHaveProperty("apps");
    expect(end).not.toHaveProperty("apps");
  });

  it("names an App that answered one call and not the next as both", async () => {
    const { ask, client } = setUp({
      steps: [
        [findWorkers],
        () => {
          client.answer("worker", down);
          return [findWorkers];
        },
        "Two, then nothing.",
      ],
    });

    const { reply } = await ask("How many Workers?");

    expect(reply).toMatchObject({
      apps: ["worker"],
      unanswered: [{ app: "worker" }],
    });
  });

  it.each<[string, FakeStep, NotAnswered | undefined]>([
    ["a refusal", [{ name: "worker_get_worker", input: {} }], undefined],
    [
      "a record not found",
      [{ name: "worker_get_worker", input: { id: "w9" } }],
      undefined,
    ],
    ["a 403", [findWorkers], { kind: "not-permitted" }],
    ["a 404", [findWorkers], { kind: "no-such-tool" }],
  ])("ends plainly complete after %s", async (_, calls, as) => {
    const { ask, client } = setUp({
      steps: [
        () => {
          if (as) client.answer("worker", as);
          return calls as never;
        },
        "Done.",
      ],
    });

    const { reply, end } = await ask("Hello");

    expect(reply.endReason).toBe("complete");
    expect(reply).not.toHaveProperty("unanswered");
    expect(end).not.toHaveProperty("unanswered");
  });
});

describe("an App with no known list of Tools", () => {
  it("is left out, the model told so beside the Location, and the reply ends plainly complete", async () => {
    const { ask, client, model } = setUp({ steps: ["Hello."], listWaitMs: 30 });
    client.answer("account", "never");

    const { reply } = await ask("Hello");

    expect(model.requests[0].turns).toEqual([
      {
        role: "user",
        text: "[Account's tools aren't available just now]\n[Sun 20 Dec 2026. In Worker at /worker, \"Workers\"]\nHello",
      },
    ]);
    expect(reply.endReason).toBe("complete");
    expect(reply).not.toHaveProperty("unanswered");
  });

  it("says nothing beside the Location when every App has a list", async () => {
    const { ask, model } = setUp({ steps: ["Hello."] });

    await ask("Hello");

    expect(model.requests[0].turns[0].text).toBe(
      '[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nHello',
    );
  });

  it.each<[NotAnswered, string, object]>([
    [down, "Account isn't answering just now.", { app: "account" }],
    [
      { kind: "maintenance" },
      "Account is down for maintenance.",
      { app: "account", maintenance: true },
    ],
  ])(
    "counts as not answering when the model asks for one of its Tools anyway",
    async (as, sentence, unanswered) => {
      const { ask, client, toldBefore } = setUp({
        steps: [[findAccounts], "I couldn't check Account."],
      });
      client.answer("account", as);

      const { reply, toolCalls } = await ask("How many Accounts?");

      expect(toldBefore(1)).toEqual([{ error: sentence }]);
      expect(client.calls).toEqual([]);
      expect(toolCalls).toEqual([]);
      expect(reply).toMatchObject({
        endReason: "complete",
        unanswered: [unanswered],
      });
    },
  );
});

describe("an App the User has no access to, refusing them its list of Tools", () => {
  const noAccess: NotAnswered = { kind: "not-permitted" };
  const told = "The User doesn't have access to Account.";

  it("is said so to the model beside the Location, never as not available, when no list of its Tools is known", async () => {
    const { ask, client, model, toldBefore } = setUp({
      steps: [[findAccounts], "You don't have access to Account."],
    });
    client.answer("account", noAccess);

    const { reply, toolCalls } = await ask("How many Accounts?");

    expect(model.requests[0].turns).toEqual([
      {
        role: "user",
        text: `[${told}]\n[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nHow many Accounts?`,
      },
    ]);
    // Asked for one of its Tools anyway, the model is told the same.
    expect(toldBefore(1)).toEqual([{ error: told }]);
    expect(client.calls).toEqual([]);
    expect(toolCalls).toEqual([]);
    // Plainly complete: the App answered, the User just has no access.
    expect(reply.endReason).toBe("complete");
    expect(reply).not.toHaveProperty("unanswered");
  });

  it("leaves the list every User shares as it was: the next User with access is offered the App's Tools", async () => {
    const { ask, client, model } = setUp({ steps: ["Hello."] });
    client.answer("account", noAccess);
    await ask("Hello");
    expect(model.requests[0].tools?.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      "worker_get_worker",
    ]);

    client.answer("account");
    await ask("Hello");

    expect(model.requests[1].tools?.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      "worker_get_worker",
      "account_find_accounts",
    ]);
    expect(model.requests[1].turns[0].text).not.toContain("Account");
  });

  it("is said so beside the Location when another User's list is known too, and none of its Tools offered: a call to one is answered by the Shell", async () => {
    let at = start;
    const { ask, client, model, toldBefore } = setUp({
      steps: [[findAccounts], "You don't have access to Account."],
      now: () => at,
    });
    // Someone with access is listed Account's Tools, which are then kept.
    await ask("How many Accounts?");
    at = new Date(start.getTime() + 6 * 60 * 1000);
    client.answer("account", noAccess);

    const { reply, toolCalls } = await ask("How many Accounts?");

    const request = model.requests[2];
    expect(request.turns[0].text).toBe(
      `[${told}]\n[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nHow many Accounts?`,
    );
    expect(request.tools?.map(({ name }) => name)).toEqual([
      "worker_find_workers",
      "worker_get_worker",
    ]);
    // Asked for one of its Tools anyway, the model is told the same, and
    // Account is asked nothing: its one call is the first User's.
    expect(toldBefore(3)).toEqual([{ error: told }]);
    expect(client.calls.map(({ app }) => app)).toEqual(["account"]);
    expect(toolCalls).toEqual([]);
    expect(reply.endReason).toBe("complete");
    expect(reply).not.toHaveProperty("unanswered");

    // The list is still the one known: a User with access is offered it.
    client.answer("account");
    await ask("How many Accounts?");
    expect(model.requests[4].tools?.map(({ name }) => name)).toContain(
      "account_find_accounts",
    );
    expect(model.requests[4].turns[0].text).not.toContain("access");
  });
});

describe("an App that refuses the credential", () => {
  it("stops the reply at once, with no further model or tool calls, and ends it failed with what streamed", async () => {
    const { ask, client, model } = setUp({
      steps: [
        () => {
          client.answer("worker", { kind: "credential" });
          return { text: "Let me look. ", calls: [findWorkers] };
        },
        [findAccounts],
        "Never said.",
      ],
    });

    const { text, end, reply } = await ask("How many Workers?");

    expect(text).toBe("Let me look. ");
    expect(end).toEqual({ type: "end", reason: "failed" });
    expect(reply).toMatchObject({ text: "Let me look. ", endReason: "failed" });
    expect(model.requests).toHaveLength(1);
    expect(client.calls.map(({ app }) => app)).toEqual(["worker"]);
  });

  it("lets a call already running finish, and keeps it as it answered", async () => {
    accountTakesMs = 150;
    const { ask, client, model } = setUp({
      steps: [
        () => {
          client.answer("worker", { kind: "credential" });
          return [findWorkers, findAccounts];
        },
        "Never said.",
      ],
    });

    const { end, reply, toolCalls } = await ask("How many of each?");

    expect(toolCalls.map(({ app, answer }) => [app, answer]).sort()).toEqual([
      ["account", { result: { total: 1 } }],
      ["worker", { unanswered: "credential" }],
    ]);
    // Account answered, so the reply is from it.
    expect(end).toEqual({ type: "end", reason: "failed", apps: ["account"] });
    expect(reply.endReason).toBe("failed");
    expect(model.requests).toHaveLength(1);
  });
});

describe("Try again after an App didn't answer", () => {
  /** A reply Worker doesn't answer, then whatever `then` holds. */
  function unansweredThen(...then: FakeStep[]) {
    const set = setUp({
      steps: [
        () => {
          // Only the first reply finds Worker down.
          if (set.model.requests.length === 1)
            set.client.answer("worker", down);
          return [findWorkers];
        },
        ([found]) =>
          "error" in found.content
            ? "I couldn't check Worker."
            : "Two Workers.",
        ...then,
      ],
    });
    return set;
  }

  it("replies afresh to the same message, leaving the old reply and its tool calls out of the model's history", async () => {
    const { ask, tryAgain, client, model } = unansweredThen();
    const first = await ask("How many Workers?");
    client.answer("worker");

    const again = await tryAgain("How many Workers?", first.id);

    expect(again.text).toBe("Two Workers.");
    expect(again.reply).not.toHaveProperty("unanswered");
    expect(model.requests[2].turns).toEqual([
      {
        role: "user",
        text: '[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nHow many Workers?',
      },
    ]);
  });

  it("keeps the old reply and its tool calls stored, but out of the transcript on reload and of later history", async () => {
    const { ask, tryAgain, load, client, model } = unansweredThen();
    const first = await ask("How many Workers?");
    client.answer("worker");
    const again = await tryAgain("How many Workers?", first.id);

    expect(again.messages.map(({ role, text }) => [role, text])).toEqual([
      ["user", "How many Workers?"],
      ["assistant", "I couldn't check Worker."],
      ["assistant", "Two Workers."],
    ]);
    expect(again.toolCalls.map(({ replyId }) => replyId)).toEqual([
      first.reply.id,
      again.reply.id,
    ]);
    expect(
      (await load(first.id)).messages.map(({ role, text }) => [role, text]),
    ).toEqual([
      ["user", "How many Workers?"],
      ["assistant", "Two Workers."],
    ]);

    await ask("Thanks", first.id);

    expect(said(model.requests.at(-1)!.turns)).toEqual([
      [
        "user",
        '[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nHow many Workers?',
      ],
      ["assistant", "Two Workers."],
      ["user", '[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nThanks'],
    ]);
    // The old reply's lookup isn't replayed: only the new one's, then this
    // reply's own.
    expect(toldIn(model.requests.at(-1)!.turns)).toEqual([
      { result: { total: 2 } },
      { result: { total: 2 } },
    ]);
  });

  it("keeps the partial answer in the history when the User carries on instead", async () => {
    const { ask, load, model } = unansweredThen();
    const first = await ask("How many Workers?");

    await ask("Never mind", first.id);

    expect(said(model.requests.at(-1)!.turns)).toEqual([
      [
        "user",
        '[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nHow many Workers?',
      ],
      ["assistant", "I couldn't check Worker."],
      [
        "user",
        '[Sun 20 Dec 2026. In Worker at /worker, "Workers"]\nNever mind',
      ],
    ]);
    // With what the model was told of the App that didn't answer.
    expect(toldIn(model.requests.at(-1)!.turns)[0]).toEqual({
      error: "Worker isn't answering just now.",
    });
    expect((await load(first.id)).messages).toHaveLength(4);
  });

  it("is refused when Maintenance was the only cause", async () => {
    const { ask, tryAgain, client } = setUp({
      steps: [
        () => {
          client.answer("worker", { kind: "maintenance" });
          return [findWorkers];
        },
        "Worker is down.",
      ],
    });
    const first = await ask("How many Workers?");

    const again = await tryAgain("How many Workers?", first.id);

    expect(again.status).toBe(400);
  });
});

describe("the log of a call that wasn't answered", () => {
  it.each<[NotAnswered, string, string]>([
    [down, "unavailable: status", "warn"],
    [{ kind: "unavailable", why: "network" }, "unavailable: network", "warn"],
    [{ kind: "maintenance" }, "maintenance", "warn"],
    [{ kind: "not-permitted" }, "not-permitted", "warn"],
    [{ kind: "no-such-tool" }, "no-such-tool", "warn"],
    [
      { kind: "unavailable", why: "unreadable" },
      "unavailable: unreadable",
      "error",
    ],
    [{ kind: "credential" }, "credential", "error"],
  ])(
    "holds the App, the Tool, the kind and how long the Shell waited",
    async (as, outcome, level) => {
      const { ask, client, logged } = setUp({
        steps: [
          () => {
            client.answer("worker", as);
            return [findWorkers];
          },
          "Done.",
        ],
      });

      await ask("How many Workers?");

      expect(logged).toEqual([
        expect.objectContaining({
          app: "worker",
          tool: "find_workers",
          outcome,
          ms: expect.any(Number),
          level,
        }),
      ]);
    },
  );

  it("names a call given up on as timed out, a warning, and one answered as information", async () => {
    const { ask, client, logged } = setUp({
      steps: [
        () => {
          client.answer("worker", "never");
          return [findWorkers, findAccounts];
        },
        "Done.",
      ],
      toolCallWaitMs: 30,
    });

    await ask("How many Workers and Accounts?");

    expect(
      logged.map(({ app, outcome, level }) => [app, outcome, level]),
    ).toEqual([
      ["account", "result", "info"],
      ["worker", "unavailable: timeout", "warn"],
    ]);
    expect(logged[1].ms).toBeGreaterThanOrEqual(25);
  });
});

describe("the log of a list of Tools an App didn't give a reply", () => {
  it("holds the App, the reply's User and why, and nothing for an App that listed its Tools", async () => {
    const { ask, client, unlisted } = setUp({ steps: ["Hello."] });
    client.answer("account", { kind: "not-permitted" });

    await ask("Hello");

    expect(unlisted).toEqual([
      {
        app: "account",
        sub: bob.id,
        ms: expect.any(Number),
        outcome: "not-permitted",
      },
    ]);
  });
});

describe("the log of a call the Shell answers itself", () => {
  /** What a call nobody was asked logs, beside what says which it was. */
  const notAsked = (bob: object) => ({
    sub: "auth0|bob",
    conversation: expect.any(String),
    reply: expect.any(String),
    ms: 0,
    level: "warn",
    ...bob,
  });

  it("holds the Tool, the App and why for a later call to an App that didn't answer, and keeps no such call", async () => {
    const { ask, client, logged } = setUp({
      steps: [
        () => {
          client.answer("worker", down);
          return [findWorkers];
        },
        [{ name: "worker_get_worker", input: { id: "w9" } }],
        "I couldn't check Worker.",
      ],
    });

    const { toolCalls } = await ask("Who is w9?");

    expect(logged).toEqual([
      expect.objectContaining({ outcome: "unavailable: status" }),
      notAsked({
        tool: "get_worker",
        app: "worker",
        outcome: "not_asked: unavailable: status",
      }),
    ]);
    expect(toolCalls).toHaveLength(1);
    expect(JSON.stringify(logged)).not.toContain("w9");
  });

  it("holds the same for a call to an App left out of the reply", async () => {
    const { ask, client, logged } = setUp({
      steps: [[findAccounts], "I couldn't check Account."],
    });
    client.answer("account", { kind: "maintenance" });

    const { toolCalls } = await ask("How many Accounts?");

    expect(logged).toEqual([
      notAsked({
        tool: "find_accounts",
        app: "account",
        outcome: "not_asked: maintenance",
      }),
    ]);
    expect(toolCalls).toEqual([]);
  });

  it("holds the name the model gave, and no App, for a Tool that isn't on offer", async () => {
    const { ask, logged } = setUp({
      steps: [
        [{ name: "time_find_leave" }, { name: "a name\nno Tool could have" }],
        "I can't look that up.",
      ],
    });

    await ask("Who's off?");

    expect(logged).toEqual([
      notAsked({ tool: "time_find_leave", outcome: "not_asked: not_offered" }),
      notAsked({ tool: "unnamed", outcome: "not_asked: not_offered" }),
    ]);
  });

  it("holds each call past the reply's cap", async () => {
    const { ask, logged } = setUp({
      steps: [Array(11).fill(findWorkers), "That's 10 of them."],
    });

    const { toolCalls } = await ask("How many Workers?");

    expect(logged.filter(({ level }) => level === "warn")).toEqual([
      notAsked({
        tool: "find_workers",
        app: "worker",
        outcome: "not_asked: past_cap",
      }),
    ]);
    expect(toolCalls).toHaveLength(10);
  });
});

describe("the fake model's wait directive", () => {
  it("waits that long before it makes the calls a User's message directs", async () => {
    const { ask, client } = setUp();
    const began = performance.now();

    const { text } = await ask("How many?\nwait 60\ncall worker_find_workers");

    expect(performance.now() - began).toBeGreaterThanOrEqual(55);
    expect(client.calls).toHaveLength(1);
    expect(text).toBe("worker_find_workers found 2");
  });
});
