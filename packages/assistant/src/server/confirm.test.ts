import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { FgaUnavailable } from "@poc/fga";
import { defineTool, refuse, type Refusal } from "@poc/tools";
import type { NotAnswered } from "@poc/tools/client";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ConversationDetail, Proposal } from "../index.ts";
import { parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import { defaultLimits } from "./limits.ts";
import { confirmProposalAction } from "./proposals.ts";
import { repliesAction } from "./replies.ts";

// Confirm: the one path that asks an App to do anything. The scripted fake
// model proposes, and `@poc/tools`' in-memory stand-in serves a stand-in
// Time that keeps what it has done, by key, as an App's keys table does.

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const shellUrl = "https://poc.example";
const start = new Date("2026-12-20T10:00:00.000Z");
const seconds = (count: number) => new Date(start.getTime() + count * 1000);
const minutes = (count: number) => seconds(count * 60);

/** The context the auth middleware leaves for Bob in the Session `sid`. */
function signedInAs({
  sid = "sid-1",
  credential = { kind: "credential", credential: "time-credential" },
  user = bob,
}: { sid?: string; credential?: IssuedCredential; user?: typeof bob } = {}) {
  const context = new RouterContextProvider();
  context.set(sidContext, sid);
  context.set(userContext, user);
  context.set(impersonationContext, { offered: false });
  context.set(credentialContext, async () => credential);
  return context;
}

const json = (path: string, body: unknown, origin = shellUrl) =>
  new Request(`${shellUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });

function setUp({
  waitMs,
  user = bob,
  apps = ["time"],
}: { waitMs?: number; user?: typeof bob; apps?: string[] } = {}) {
  const signedIn = (options: Parameters<typeof signedInAs>[0] = {}) =>
    signedInAs({ user, ...options });
  /** The stand-in Time: what it has done, and how it stands now. */
  const time = {
    /** Each request for Leave it has made, by its key. */
    requested: new Map<string, { days: number }>(),
    /** How many days of Leave are left: part of what a summary says. */
    left: 10,
    /** Held, if set, before `do` does anything. */
    hold: undefined as Promise<void> | undefined,
    /** Where it says a request can be looked for: part of what it proposes. */
    link: "/time/my-time-off" as string | undefined,
    /** Thrown, if set, once `do` has made the request. */
    failsOnceMade: undefined as Error | undefined,
  };
  const leave = (key: string) => ({
    requested: true,
    link: `/time/my-time-off?request=${key}`,
    internal: "not declared, so never leaves the App",
  });
  const timeApp = {
    tools: [
      defineTool({
        name: "request_leave",
        description: "Asks for Leave for the User.",
        kind: "acts",
        action: "Request Leave",
        input: z.object({ days: z.number() }),
        output: z.object({ requested: z.boolean(), link: z.string() }),
        async propose({ days }) {
          if (days > time.left)
            return refuse("That's more than you have left.");
          return {
            summary: `Annual leave, ${days} days, leaving ${time.left - days}`,
            fingerprint: `annual:${days}:${time.left}`,
            ...(time.link && { link: time.link }),
          };
        },
        async done(key) {
          return time.requested.has(key) ? leave(key) : undefined;
        },
        async do(input, _context, key) {
          await time.hold;
          time.requested.set(key, input);
          time.left -= input.days;
          if (time.failsOnceMade) throw time.failsOnceMade;
          return leave(key);
        },
      }),
    ],
  };

  let steps: FakeStep[] = [];
  const model = fakeModel({
    reply: Array.from(
      { length: 3 },
      (_, index): FakeStep =>
        (results, request) => {
          const step = steps[index] ?? "Done.";
          return typeof step === "function" ? step(results, request) : step;
        },
    ),
  });
  const client = fakeAppTools({ time: timeApp });
  const clock = { now: start };
  const logToolCall = vi.fn();
  const options = {
    store,
    limits: defaultLimits,
    now: () => clock.now,
    shellUrl,
    navigation: async () => ["time"],
  };
  const replies = repliesAction({
    ...options,
    model,
    tools: { apps, client, logUnlisted: () => {} },
    logToolCall: () => {},
  });
  const load = conversationLoader(options);
  const confirmAction = confirmProposalAction({
    ...options,
    client,
    logToolCall,
    ...(waitMs && { waitMs }),
  });

  /** Bob's message, replied to its end by a model taking `script`'s steps. */
  async function ask(
    text: string,
    script: FakeStep[],
    conversationId?: string,
  ) {
    steps = script;
    const response = await replies({
      request: json("/assistant/replies", {
        text,
        app: "time",
        location: "/",
        pageTitle: "My time off",
        ...(conversationId && { conversationId }),
      }),
      context: signedIn(),
    });
    for await (const event of parseReplyEvents(response.body!)) {
      if (event.type === "conversation") conversationId = event.id;
    }
    return conversationId!;
  }

  /** Presses the last reply's own Try again: the route's status. */
  async function tryReplyAgain(conversationId: string) {
    steps = ["Sorry about that."];
    const response = await replies({
      request: json("/assistant/replies", {
        text: "Two days off, please",
        app: "time",
        location: "/",
        pageTitle: "My time off",
        conversationId,
        retry: true,
      }),
      context: signedIn(),
    });
    // Read to its end, so the reply is over before the next request.
    await response.text();
    return response.status;
  }

  /** The links the Conversation's replies may show, as the panel loads them. */
  async function links(conversationId: string) {
    const response = await load({
      request: new Request(
        `${shellUrl}/assistant/conversations/${conversationId}`,
      ),
      context: signedIn(),
      params: { id: conversationId },
    });
    return ((await response.json()) as ConversationDetail).links;
  }

  /** A Conversation whose last reply proposes `days` of Leave. */
  async function proposed(days = 2) {
    const conversationId = await ask("Two days off, please", [
      [{ name: "time_request_leave", input: { days } }],
      "A card is waiting for you to confirm.",
    ]);
    const [{ id: proposalId }] = await store.proposals(conversationId);
    return { conversationId, proposalId };
  }

  /** The Conversation's cards, oldest first, as the panel loads them. */
  async function cards(conversationId: string, context = signedIn()) {
    const response = await load({
      request: new Request(
        `${shellUrl}/assistant/conversations/${conversationId}`,
      ),
      context,
      params: { id: conversationId },
    });
    const detail = (await response.json()) as ConversationDetail;
    return detail.messages.flatMap((message) =>
      message.role === "assistant" && message.proposal
        ? [message.proposal]
        : [],
    );
  }

  /** Presses Confirm: the route's status and, with 200, the card it answers. */
  async function confirm(
    ids: { conversationId: string; proposalId: string },
    {
      context = signedIn(),
      origin = shellUrl,
      body = ids as unknown,
    }: {
      context?: RouterContextProvider;
      origin?: string;
      body?: unknown;
    } = {},
  ): Promise<{ status: number; card?: Proposal; error?: string }> {
    const response = await confirmAction({
      request: json("/assistant/proposals/confirm", body, origin),
      context,
    });
    const answered =
      response.status === 403
        ? {}
        : ((await response.json()) as { proposal?: Proposal; error?: string });
    return {
      status: response.status,
      ...(answered.proposal && { card: answered.proposal }),
      ...(answered.error && { error: answered.error }),
    };
  }

  /** Every call that asked Time to do it. */
  const asksToDo = () => client.calls.filter(({ step }) => step === "do");

  return {
    ask,
    proposed,
    tryReplyAgain,
    links,
    cards,
    confirm,
    asksToDo,
    time,
    model,
    client,
    clock,
    logToolCall,
  };
}

const card = {
  id: expect.any(String),
  app: "time",
  action: "Request Leave",
  summary: "Annual leave, 2 days, leaving 8",
};

describe("Confirm", () => {
  it("asks the App to do the Tool with the kept input, the Proposal's id as the key and the fingerprint, as the User, and the card reads done with where to see it", async () => {
    const { proposed, confirm, cards, asksToDo, time } = setUp();
    const ids = await proposed();

    const { status, card: answered } = await confirm(ids);

    const done = {
      ...card,
      state: "done",
      link: `/time/my-time-off?request=${ids.proposalId}`,
    };
    expect(status).toBe(200);
    expect(answered).toEqual(done);
    expect(asksToDo()).toEqual([
      {
        app: "time",
        credential: "time-credential",
        name: "request_leave",
        input: { days: 2 },
        step: "do",
        key: ids.proposalId,
        fingerprint: "annual:2:10",
        asked: {
          conversation: ids.conversationId,
          reply: expect.any(String),
        },
      },
    ]);
    expect([...time.requested]).toEqual([[ids.proposalId, { days: 2 }]]);
    expect(await cards(ids.conversationId)).toEqual([done]);
  });

  it("takes only the Proposal's id from the browser: never what to do", async () => {
    const { proposed, confirm, time } = setUp();
    const ids = await proposed();

    await confirm(ids, {
      body: { ...ids, input: { days: 9 }, fingerprint: "annual:9:10" },
    });

    expect([...time.requested.values()]).toEqual([{ days: 2 }]);
  });

  it("makes the origin check the other Assistant routes make", async () => {
    const { proposed, confirm, cards, asksToDo } = setUp();
    const ids = await proposed();

    expect(await confirm(ids, { origin: "https://evil.example" })).toEqual({
      status: 403,
    });
    expect(asksToDo()).toEqual([]);
    expect(await cards(ids.conversationId)).toEqual([
      { ...card, state: "to confirm" },
    ]);
  });

  it("refuses a body that isn't a Proposal's ids, and a Proposal that isn't the User's", async () => {
    const { proposed, confirm, asksToDo } = setUp();
    const ids = await proposed();
    const ada = signedInAs({ user: { ...bob, id: "auth0|ada" } });

    expect(await confirm(ids, { body: { proposalId: 7 } })).toEqual({
      status: 400,
      error: "invalid",
    });
    expect(await confirm(ids, { context: ada })).toEqual({
      status: 404,
      error: "not-found",
    });
    expect(await confirm({ ...ids, proposalId: "01NOSUCH" })).toEqual({
      status: 404,
      error: "not-found",
    });
    expect(asksToDo()).toEqual([]);
  });

  it("calls no model, is allowed once the Daily limit is reached, and no reply follows", async () => {
    // A User of their own, so nobody else's day is spent.
    const cy = { ...bob, id: "auth0|cy" };
    const { proposed, confirm, model } = setUp({ user: cy });
    const ids = await proposed();
    const modelCalls = model.requests.length;
    const messages = await store.messages(ids.conversationId);
    await store.addDailySpend(
      cy.id,
      "2026-12-20",
      defaultLimits.dailyLimit,
      minutes(24 * 60),
    );

    expect(await confirm(ids)).toMatchObject({
      status: 200,
      card: { state: "done" },
    });

    expect(model.requests).toHaveLength(modelCalls);
    expect(await store.messages(ids.conversationId)).toEqual(messages);
  });

  it("logs the call as any tool call is, never its input or result", async () => {
    const { proposed, confirm, logToolCall } = setUp();
    const ids = await proposed();

    await confirm(ids);

    expect(logToolCall).toHaveBeenCalledExactlyOnceWith(
      {
        tool: "request_leave",
        app: "time",
        sub: bob.id,
        conversation: ids.conversationId,
        reply: expect.any(String),
        ms: expect.any(Number),
        outcome: "result",
      },
      "info",
    );
  });
});

describe("a double click, or Confirm in a second tab", () => {
  it("does it once: the second loses the write, and asks the App nothing", async () => {
    const { proposed, confirm, asksToDo, time } = setUp();
    const ids = await proposed();

    const both = await Promise.all([confirm(ids), confirm(ids)]);

    expect(asksToDo()).toHaveLength(1);
    expect(time.requested.size).toBe(1);
    expect(both.map(({ status }) => status)).toEqual([200, 200]);
  });

  it("reads “asking” while the App is asked, to the tab that lost and to any other", async () => {
    const { proposed, confirm, cards, asksToDo, time } = setUp();
    const ids = await proposed();
    let release = () => {};
    time.hold = new Promise((resolve) => (release = resolve));

    const first = confirm(ids);
    await vi.waitFor(() => expect(asksToDo()).toHaveLength(1));

    const asking = { ...card, state: "asking" };
    expect(await cards(ids.conversationId)).toEqual([asking]);
    expect(await confirm(ids)).toEqual({ status: 200, card: asking });

    release();
    expect(await first).toMatchObject({ card: { state: "done" } });
    expect(asksToDo()).toHaveLength(1);
  });

  it("does nothing more for one that's done", async () => {
    const { proposed, confirm, asksToDo } = setUp();
    const ids = await proposed();
    await confirm(ids);

    expect(await confirm(ids)).toMatchObject({ card: { state: "done" } });
    expect(asksToDo()).toHaveLength(1);
  });
});

describe("a Proposal that no longer waits", () => {
  it("isn't done after its 30 minutes, in another Session, or once a later message has replaced it", async () => {
    const { ask, proposed, confirm, asksToDo, clock } = setUp();
    const late = await proposed();
    clock.now = minutes(30);
    expect(await confirm(late)).toMatchObject({
      card: { state: "out of date", why: "never confirmed" },
    });

    clock.now = start;
    const elsewhere = await proposed();
    expect(
      await confirm(elsewhere, { context: signedInAs({ sid: "sid-2" }) }),
    ).toMatchObject({ card: { state: "out of date", why: "never confirmed" } });

    const replaced = await proposed();
    await ask("Never mind", ["All right."], replaced.conversationId);
    expect(await confirm(replaced)).toMatchObject({
      card: { state: "out of date", why: "replaced" },
    });

    expect(asksToDo()).toEqual([]);
  });
});

describe("when what the App would do has changed", () => {
  it("does nothing, and the card is out of date with what it would do now", async () => {
    const { proposed, confirm, cards, time, logToolCall } = setUp();
    const ids = await proposed();
    // Bob has since taken a day another way.
    time.left = 9;

    const changed = {
      ...card,
      state: "out of date",
      why: "changed",
      changedTo: "Annual leave, 2 days, leaving 7",
    };
    expect(await confirm(ids)).toEqual({ status: 200, card: changed });
    expect(time.requested.size).toBe(0);
    expect(await cards(ids.conversationId)).toEqual([changed]);
    expect(logToolCall).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "out_of_date" }),
      "info",
    );
    // It can't be confirmed again: the User asks the Assistant afresh.
    expect(await confirm(ids)).toEqual({ status: 200, card: changed });
    expect(time.requested.size).toBe(0);
  });
});

describe("when Confirm goes wrong", () => {
  it("reads not done with the App's reason, and no Try again, for the App's own refusal", async () => {
    const { proposed, confirm, cards, asksToDo, time } = setUp();
    const ids = await proposed();
    time.left = 1;

    const refused = {
      ...card,
      state: "not done",
      why: "refused",
      reason: "That's more than you have left.",
    };
    expect(await confirm(ids)).toEqual({ status: 200, card: refused });
    expect(await cards(ids.conversationId)).toEqual([refused]);

    expect(await confirm(ids)).toEqual({ status: 200, card: refused });
    expect(asksToDo()).toHaveLength(1);
    expect(time.requested.size).toBe(0);
  });

  it.each<[string, NotAnswered]>([
    ["a Tool that has gone", { kind: "no-such-tool" }],
    ["access lost", { kind: "not-permitted" }],
  ])(
    "reads not done, as the App can't do it now, with no Try again, for %s",
    async (_, as) => {
      const { proposed, confirm, cards, asksToDo, client } = setUp();
      const ids = await proposed();
      client.answer("time", as);

      const cannot = { ...card, state: "not done", why: "cannot" };
      expect(await confirm(ids)).toEqual({ status: 200, card: cannot });
      expect(await cards(ids.conversationId)).toEqual([cannot]);

      client.answer("time");
      await confirm(ids);
      expect(asksToDo()).toHaveLength(1);
    },
  );

  it.each<[string, NotAnswered]>([
    ["Maintenance", { kind: "maintenance" }],
    [
      "FGA not answering the App, in the App's own word that it ran nothing",
      { kind: "unavailable", why: "status", status: 503, ranNothing: true },
    ],
  ])(
    "reads not done, with Try again, for %s, and Try again does it with the same key",
    async (_, as) => {
      const { proposed, confirm, cards, asksToDo, client, time } = setUp();
      const ids = await proposed();
      client.answer("time", as);

      const unavailable = {
        ...card,
        state: "not done",
        why: "unavailable",
        retriable: true,
      };
      expect(await confirm(ids)).toEqual({ status: 200, card: unavailable });
      expect(await cards(ids.conversationId)).toEqual([unavailable]);

      client.answer("time");
      expect(await confirm(ids)).toMatchObject({ card: { state: "done" } });
      expect(asksToDo().map(({ key }) => key)).toEqual([
        ids.proposalId,
        ids.proposalId,
      ]);
      expect([...time.requested.keys()]).toEqual([ids.proposalId]);
    },
  );

  it("reads not done, signed out, where the App refuses the credential or the Session has none to give", async () => {
    const { proposed, confirm, cards, asksToDo, client } = setUp();
    const signedOut = { ...card, state: "not done", why: "signed out" };

    const refused = await proposed();
    client.answer("time", { kind: "credential" });
    expect(await confirm(refused)).toEqual({ status: 200, card: signedOut });
    expect(await cards(refused.conversationId)).toEqual([signedOut]);
    client.answer("time");

    const none = await proposed();
    expect(
      await confirm(none, {
        context: signedInAs({
          credential: { kind: "unavailable", reason: "no-id-token" },
        }),
      }),
    ).toEqual({ status: 200, card: signedOut });
    expect(asksToDo()).toHaveLength(1);
  });

  it.each<[string, NotAnswered | "never"]>([
    ["doesn't answer in time", "never"],
    ["fails part-way", { kind: "unavailable", why: "status", status: 500 }],
    [
      "is behind something that answers 503 for it, which says nothing of the App",
      { kind: "unavailable", why: "status", status: 503 },
    ],
    ["can't be reached", { kind: "unavailable", why: "network" }],
    ["answers what can't be read", { kind: "unavailable", why: "unreadable" }],
  ])(
    "can't tell whether it was done when the App %s, with Try again and where to look",
    async (_, as) => {
      const { proposed, confirm, cards, client } = setUp({ waitMs: 20 });
      const ids = await proposed();
      client.answer("time", as);

      const unknown = {
        ...card,
        state: "unknown",
        link: "/time/my-time-off",
        retriable: true,
      };
      expect(await confirm(ids)).toEqual({ status: 200, card: unknown });
      expect(await cards(ids.conversationId)).toEqual([unknown]);
    },
  );

  it("can't tell, either, of one that has sat at asking for over 30 seconds, as when the Shell's server died asking", async () => {
    const { proposed, cards, clock } = setUp();
    const ids = await proposed();
    await store.askProposal(
      ids.conversationId,
      { id: ids.proposalId, state: "to confirm" },
      start.toISOString(),
    );

    clock.now = seconds(30);
    expect(await cards(ids.conversationId)).toEqual([
      { ...card, state: "asking" },
    ]);
    clock.now = seconds(31);
    expect(await cards(ids.conversationId)).toEqual([
      {
        ...card,
        state: "unknown",
        link: "/time/my-time-off",
        retriable: true,
      },
    ]);
  });

  it("can't tell where the App fails once it has begun to do it, FGA's silence included, and Try again answers what it did", async () => {
    const { proposed, confirm, cards, time } = setUp();
    const ids = await proposed();
    time.failsOnceMade = new FgaUnavailable();

    const unknown = {
      ...card,
      state: "unknown",
      link: "/time/my-time-off",
      retriable: true,
    };
    expect(await confirm(ids)).toEqual({ status: 200, card: unknown });
    expect(await cards(ids.conversationId)).toEqual([unknown]);
    expect(time.requested.size).toBe(1);

    expect(await confirm(ids)).toMatchObject({ card: { state: "done" } });
    expect(time.requested.size).toBe(1);
  });

  it.each<[string, NotAnswered]>([
    ["Maintenance", { kind: "maintenance" }],
    [
      "FGA not answering the App",
      { kind: "unavailable", why: "status", status: 503, ranNothing: true },
    ],
    ["access lost", { kind: "not-permitted" }],
    ["the credential refused", { kind: "credential" }],
  ])(
    "still can't tell when a Try again after that meets %s: the App said only that it did nothing this time",
    async (_, as) => {
      const { proposed, confirm, cards, client, time } = setUp();
      const ids = await proposed();
      time.failsOnceMade = new Error("The connection dropped");
      await confirm(ids);
      expect(time.requested.size).toBe(1);

      client.answer("time", as);
      const unknown = {
        ...card,
        state: "unknown",
        link: "/time/my-time-off",
        retriable: true,
      };
      expect(await confirm(ids)).toEqual({ status: 200, card: unknown });
      expect(await cards(ids.conversationId)).toEqual([unknown]);

      client.answer("time");
      expect(await confirm(ids)).toMatchObject({ card: { state: "done" } });
    },
  );

  it("links where nobody can tell to the App's root, unless the App proposed a path of its own to look at", async () => {
    for (const link of [undefined, "/worker/w1", "//evil.example/time"]) {
      const { proposed, confirm, client, time } = setUp();
      time.link = link;
      const ids = await proposed();
      client.answer("time", { kind: "unavailable", why: "network" });

      expect(await confirm(ids)).toMatchObject({
        card: { state: "unknown", link: "/time" },
      });
    }
  });

  it.each<[string, Refusal]>([
    [
      "a call the Shell made wrongly",
      {
        reason: "invalid_call",
        message:
          "This tool does nothing without the key and the fingerprint of what was confirmed.",
      },
    ],
    [
      "input that no longer fits",
      { reason: "invalid_input", message: "The input doesn't fit: days" },
    ],
    [
      "a record that has gone",
      {
        reason: "not_found",
        message: "No such Worker among those the User can see.",
      },
    ],
  ])(
    "reads not done, as the App can't do it now, for %s: only the Tool's own refusal is the card's to show",
    async (_, refusal) => {
      const { proposed, confirm, cards, client } = setUp();
      const ids = await proposed();
      client.run = async () => ({ kind: "refusal", refusal });

      const cannot = { ...card, state: "not done", why: "cannot" };
      expect(await confirm(ids)).toEqual({ status: 200, card: cannot });
      expect(await cards(ids.conversationId)).toEqual([cannot]);
    },
  );
});

describe("a done Proposal's link", () => {
  it("is one the Conversation's replies may show, as any link a Tool returned is", async () => {
    const { proposed, confirm, links } = setUp();
    const ids = await proposed();
    const made = `/time/my-time-off?request=${ids.proposalId}`;
    expect(await links(ids.conversationId)).not.toContain(made);

    await confirm(ids);

    expect(await links(ids.conversationId)).toContain(made);
  });
});

describe("the reply's own Try again, where an App of its didn't answer and it made a Proposal", () => {
  /** A reply that proposes, with a lookup in Worker that got no answer. */
  const proposedBesideNoAnswer = async (context: ReturnType<typeof setUp>) => {
    const conversationId = await context.ask("Two days off, please", [
      [
        { name: "worker_find_workers", input: {} },
        { name: "time_request_leave", input: { days: 2 } },
      ],
      "A card is waiting for you to confirm.",
    ]);
    const [{ id: proposalId }] = await store.proposals(conversationId);
    return { conversationId, proposalId };
  };
  const withWorker = () => setUp({ apps: ["time", "worker"], waitMs: 20 });

  it("replaces the reply while its Proposal has only waited", async () => {
    const context = withWorker();
    const ids = await proposedBesideNoAnswer(context);

    expect(await context.tryReplyAgain(ids.conversationId)).toBe(200);
    expect(await context.cards(ids.conversationId)).toEqual([]);
  });

  it("is refused once the Proposal is done, so the card and what the model is told of it stay", async () => {
    const context = withWorker();
    const { confirm, tryReplyAgain, cards, ask, model } = context;
    const ids = await proposedBesideNoAnswer(context);
    await confirm(ids);

    expect(await tryReplyAgain(ids.conversationId)).toBe(400);

    expect(await cards(ids.conversationId)).toMatchObject([{ state: "done" }]);
    await ask("And now?", ["Let me see."], ids.conversationId);
    expect(
      model.requests
        .at(-1)!
        .turns.flatMap((turn) => turn.toolResults ?? [])
        .map(({ content }) => content),
    ).toContainEqual(
      expect.objectContaining({
        proposed: "The User confirmed this after you replied, and it was done.",
      }),
    );
  });

  it("is refused while the App is being asked, and where nobody can tell whether it was done", async () => {
    const asking = withWorker();
    const first = await proposedBesideNoAnswer(asking);
    let release = () => {};
    asking.time.hold = new Promise((resolve) => (release = resolve));
    const confirming = asking.confirm(first);
    await vi.waitFor(() => expect(asking.asksToDo()).toHaveLength(1));
    expect(await asking.tryReplyAgain(first.conversationId)).toBe(400);
    release();
    await confirming;

    const unknown = withWorker();
    const second = await proposedBesideNoAnswer(unknown);
    unknown.client.answer("time", { kind: "unavailable", why: "network" });
    await unknown.confirm(second);
    expect(await unknown.tryReplyAgain(second.conversationId)).toBe(400);
    expect(await unknown.cards(second.conversationId)).toMatchObject([
      { state: "unknown" },
    ]);
  });
});

describe("Try again", () => {
  it("reuses the key, so what the App did the first time is answered and nothing is done twice", async () => {
    const { proposed, confirm, asksToDo, client, time } = setUp({ waitMs: 50 });
    const ids = await proposed();
    // Time does it, but its answer never reaches the Shell.
    const { run } = client;
    client.run = async (...args) => {
      await run(...args);
      return { kind: "unavailable", why: "network" };
    };
    expect(await confirm(ids)).toMatchObject({ card: { state: "unknown" } });
    expect(time.requested.size).toBe(1);
    client.run = run;

    expect(await confirm(ids)).toEqual({
      status: 200,
      card: {
        ...card,
        state: "done",
        link: `/time/my-time-off?request=${ids.proposalId}`,
      },
    });
    expect(asksToDo().map(({ key }) => key)).toEqual([
      ids.proposalId,
      ids.proposalId,
    ]);
    expect([...time.requested]).toEqual([[ids.proposalId, { days: 2 }]]);
  });

  it("asks again for one left at asking for over 30 seconds", async () => {
    const { proposed, confirm, clock, time } = setUp();
    const ids = await proposed();
    await store.askProposal(
      ids.conversationId,
      { id: ids.proposalId, state: "to confirm" },
      start.toISOString(),
    );
    clock.now = seconds(31);

    expect(await confirm(ids)).toMatchObject({ card: { state: "done" } });
    expect(time.requested.size).toBe(1);
  });

  it("is offered only within the Proposal's 30 minutes, in its Session, while its reply is the last message", async () => {
    const { ask, proposed, confirm, cards, asksToDo, client, clock } = setUp();
    const ids = await proposed();
    client.answer("time", { kind: "maintenance" });
    await confirm(ids);
    client.answer("time");
    const unavailable = { ...card, state: "not done", why: "unavailable" };

    expect(
      await cards(ids.conversationId, signedInAs({ sid: "sid-2" })),
    ).toEqual([unavailable]);
    clock.now = minutes(30);
    expect(await cards(ids.conversationId)).toEqual([unavailable]);
    expect(await confirm(ids)).toEqual({ status: 200, card: unavailable });
    expect(asksToDo()).toHaveLength(1);

    clock.now = minutes(1);
    await ask("Never mind", ["All right."], ids.conversationId);
    expect(await confirm(ids)).toEqual({ status: 200, card: unavailable });
    expect(asksToDo()).toHaveLength(1);
  });

  it("loses to a later Try again: an answer that comes after its Confirm was given up on changes nothing", async () => {
    const { proposed, confirm, cards, asksToDo, clock, time } = setUp();
    const ids = await proposed();
    let release = () => {};
    time.hold = new Promise((resolve) => (release = resolve));
    const slow = confirm(ids);
    await vi.waitFor(() => expect(asksToDo()).toHaveLength(1));

    // Given up on, and tried again, which Maintenance answers.
    clock.now = seconds(31);
    const stored = (await store.proposals(ids.conversationId))[0];
    await store.askProposal(
      ids.conversationId,
      stored,
      clock.now.toISOString(),
    );
    await store.settleProposal(
      ids.conversationId,
      ids.proposalId,
      clock.now.toISOString(),
      { state: "not done", why: "unavailable" },
    );

    release();
    await slow;
    expect(await cards(ids.conversationId)).toMatchObject([
      { state: "not done", why: "unavailable" },
    ]);
  });
});

describe("what the model is told of a confirmed Proposal, at the User's next message", () => {
  const toldAfter = async (
    arrange: (context: ReturnType<typeof setUp>) => void,
  ) => {
    const context = setUp({ waitMs: 20 });
    const { ask, proposed, confirm, model } = context;
    const ids = await proposed();
    arrange(context);
    await confirm(ids);

    await ask("And now?", ["Let me see."], ids.conversationId);

    return {
      ids,
      told: model.requests
        .at(-1)!
        .turns.flatMap((turn) => turn.toolResults ?? [])
        .map(({ content }) => content),
    };
  };

  it("is that it was done, with the Tool's result", async () => {
    const { ids, told } = await toldAfter(() => {});

    expect(told).toEqual([
      {
        proposed: "The User confirmed this after you replied, and it was done.",
        result: {
          requested: true,
          link: `/time/my-time-off?request=${ids.proposalId}`,
        },
      },
    ]);
  });

  it("is the App's reason where it refused", async () => {
    const { told } = await toldAfter(({ time }) => {
      time.left = 0;
    });

    expect(told).toEqual([
      {
        proposed:
          "The User confirmed this, but the App refused, and nothing was done: That's more than you have left.",
      },
    ]);
  });

  it("is that nothing was done where it had changed, or the App couldn't", async () => {
    const changed = await toldAfter(({ time }) => {
      time.left = 9;
    });
    const maintenance = await toldAfter(({ client }) =>
      client.answer("time", { kind: "maintenance" }),
    );

    expect(changed.told).toEqual([
      { proposed: expect.stringMatching(/had changed.*nothing was done/) },
    ]);
    expect(maintenance.told).toEqual([
      { proposed: expect.stringMatching(/couldn't do it.*Nothing was done/) },
    ]);
  });

  it("is that nobody knows, where the App gave no answer", async () => {
    const { told } = await toldAfter(({ client }) =>
      client.answer("time", "never"),
    );

    expect(told).toEqual([
      {
        proposed:
          "The User confirmed this, but the App gave no clear answer, so nobody knows whether it was done. Don't say it was or it wasn't: look it up, or tell the User to check.",
      },
    ]);
  });

  it("is never that nothing was done, where a Try again of one nobody could tell of met an App that was unavailable", async () => {
    const context = setUp({ waitMs: 20 });
    const { ask, proposed, confirm, model, client, time } = context;
    const ids = await proposed();
    time.failsOnceMade = new FgaUnavailable();
    await confirm(ids);
    client.answer("time", { kind: "maintenance" });
    await confirm(ids);

    await ask("And now?", ["Let me see."], ids.conversationId);

    expect(
      model.requests
        .at(-1)!
        .turns.flatMap((turn) => turn.toolResults ?? [])
        .map(({ content }) => content),
    ).toEqual([
      { proposed: expect.stringMatching(/nobody knows whether it was done/) },
    ]);
  });

  it("leaves the card as Confirm left it", async () => {
    const context = setUp();
    const { ask, proposed, confirm, cards } = context;
    const ids = await proposed();
    await confirm(ids);

    await ask("Thanks", ["You're welcome."], ids.conversationId);

    expect(await cards(ids.conversationId)).toMatchObject([{ state: "done" }]);
  });
});

describe("what the model is told of a confirmed Proposal once its App's Tools aren't offered the User", () => {
  /**
   * The text of the turns of the model's next request, after a Confirm
   * that `arrange` set up and Time then refusing the User its Tools.
   */
  const textAfter = async (
    arrange: (context: ReturnType<typeof setUp>) => void,
  ) => {
    const context = setUp({ waitMs: 20 });
    const { ask, proposed, confirm, model, client, clock } = context;
    const ids = await proposed();
    arrange(context);
    await confirm(ids);
    // Time's list is asked for again, and it refuses the User.
    clock.now = minutes(10);
    client.answer("time", { kind: "not-permitted" });

    await ask("And now?", ["Let me see."], ids.conversationId);

    const { turns } = model.requests.at(-1)!;
    expect(turns.flatMap((turn) => turn.toolResults ?? [])).toEqual([]);
    return turns.map(({ text }) => text).join("\n");
  };

  it("is that it was done, in the Shell's words, and nothing of the Tool's result", async () => {
    const text = await textAfter(() => {});

    expect(text).toContain(
      "[You proposed an action in Time then: The User confirmed this after you replied, and it was done.]",
    );
    expect(text).not.toContain("requested");
    expect(text).not.toContain("/time/my-time-off");
  });

  it("is that the App refused, and nothing of the App's reason", async () => {
    const text = await textAfter(({ time }) => {
      time.left = 0;
    });

    expect(text).toContain(
      "[You proposed an action in Time then: The User confirmed this, but the App refused, and nothing was done.]",
    );
    expect(text).not.toContain("more than you have left");
  });
});

describe("what the model is told of a confirmed Proposal once its call is too old to replay", () => {
  it("is that it was done, in the Shell's words, with the call itself not replayed", async () => {
    const { ask, proposed, confirm, model, clock } = setUp({ waitMs: 20 });
    const ids = await proposed();
    await confirm(ids);
    // A day and more later: the proposing call is past the replay window.
    clock.now = minutes(25 * 60);

    await ask("Did that go through?", ["Let me see."], ids.conversationId);

    const { turns } = model.requests.at(-1)!;
    expect(turns.flatMap((turn) => turn.toolResults ?? [])).toEqual([]);
    const text = turns.map(({ text }) => text).join("\n");
    expect(text).toContain(
      "[You proposed an action in Time then: The User confirmed this after you replied, and it was done.]",
    );
    expect(text).not.toContain("/time/my-time-off");
  });
});
