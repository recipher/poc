import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { defineTool, refuse } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ConversationDetail, Proposal } from "../index.ts";
import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import { defaultLimits } from "./limits.ts";
import { cancelProposalAction } from "./proposals.ts";
import { repliesAction } from "./replies.ts";

// A reply that proposes an action: the scripted fake model asks for a Tool
// that acts, and `@poc/tools`' in-memory stand-in serves a stand-in Time.

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const ada = { id: "auth0|ada", name: "Ada", email: "ada@example.com" };
const shellUrl = "https://poc.example";
const start = new Date("2026-12-20T10:00:00.000Z");
const minutes = (count: number) => new Date(start.getTime() + count * 60_000);

/** Every request for Leave the stand-in Time has really made. */
const requested: unknown[] = [];
beforeEach(() => {
  requested.length = 0;
});

/** Time's stand-in: one Tool that acts, and one that reads. */
const timeApp = {
  tools: [
    defineTool({
      name: "request_leave",
      description: "Asks for Leave for the User.",
      kind: "acts",
      action: "Request Leave",
      input: z.object({ days: z.number() }),
      output: z.object({ requested: z.boolean() }),
      async propose({ days }) {
        if (days > 5) return refuse("That overlaps Leave you already have.");
        return {
          summary: `Annual leave, ${days} days`,
          fingerprint: `annual:${days}`,
        };
      },
      done: async () => undefined,
      async do(input) {
        requested.push(input);
        return { requested: true };
      },
    }),
    defineTool({
      name: "get_my_time_off",
      description: "The User's own Time off.",
      kind: "reads",
      input: z.object({}),
      output: z.object({ left: z.number() }),
      run: async () => ({ left: 12 }),
    }),
  ],
};

/**
 * The context the auth middleware leaves for Bob in the Session `sid`, or
 * for Ada impersonating him.
 */
function signedIn({
  sid = "sid-1",
  impersonator,
}: { sid?: string; impersonator?: typeof ada } = {}) {
  const context = new RouterContextProvider();
  context.set(sidContext, sid);
  context.set(userContext, bob);
  context.set(impersonationContext, { offered: false, impersonator });
  context.set(credentialContext, async (app): Promise<IssuedCredential> => ({
    kind: "credential",
    credential: `${app}-credential`,
  }));
  return context;
}

const json = (path: string, body: unknown, origin = shellUrl) =>
  new Request(`${shellUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });

/** Asks for `days` of Leave, then says a card waits. */
const propose = (days = 2): FakeStep[] => [
  [{ name: "time_request_leave", input: { days } }],
  "A card is waiting for you to confirm.",
];

/** Proposes 2 days of Leave, then fails, as a model that throws does. */
const proposeThenFail: FakeStep[] = [
  [{ name: "time_request_leave", input: { days: 2 } }],
  () => {
    throw new Error("The model fell over");
  },
];

function setUp(steps?: FakeStep[] | ((said: string) => FakeStep[])) {
  const scripted = typeof steps === "function" ? steps : () => steps;
  /** The User's latest message: each reply's steps are worked out from it. */
  let said = "";
  const model = fakeModel({
    reply: Array.from(
      { length: 4 },
      (_, index): FakeStep =>
        (results, request) => {
          const step = (scripted(said) ?? ["Hello."])[index] ?? "Done.";
          return typeof step === "function" ? step(results, request) : step;
        },
    ),
  });
  const client = fakeAppTools({ time: timeApp });
  const clock = { now: start };
  const options = {
    store,
    limits: defaultLimits,
    now: () => clock.now,
    shellUrl,
  };
  const replies = repliesAction({
    ...options,
    model,
    tools: { apps: ["time"], client, logUnlisted: () => {} },
    logToolCall: () => {},
  });
  const load = conversationLoader(options);
  const cancelAction = cancelProposalAction(options);

  /** Bob's message, replied to its end: the stream's events and what's kept. */
  async function ask(
    text: string,
    {
      context = signedIn(),
      conversationId,
      retry,
    }: {
      context?: RouterContextProvider;
      conversationId?: string;
      retry?: true;
    } = {},
  ) {
    said = text;
    const response = await replies({
      request: json("/assistant/replies", {
        text,
        app: "time",
        location: "/",
        pageTitle: "My time off",
        ...(conversationId && { conversationId }),
        ...(retry && { retry }),
      }),
      context,
    });
    expect(response.status).toBe(200);
    const events: ReplyEvent[] = [];
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
    }
    const { id } = events[0] as { id: string };
    return {
      id,
      events,
      proposed: events.flatMap((event) =>
        event.type === "proposal" ? [event.proposal] : [],
      ),
      reply: (await store.messages(id)).at(-1)!,
      proposals: await store.proposals(id),
    };
  }

  /** The cards of the Conversation `id`, oldest first, as the panel loads them. */
  async function cards(id: string, context = signedIn()): Promise<Proposal[]> {
    const response = await load({
      request: new Request(`${shellUrl}/assistant/conversations/${id}`),
      context,
      params: { id },
    });
    const detail = (await response.json()) as ConversationDetail;
    return detail.messages.flatMap((message) =>
      message.role === "assistant" && message.proposal
        ? [message.proposal]
        : [],
    );
  }

  async function cancel(
    conversationId: string,
    proposalId: string,
    { context = signedIn(), origin = shellUrl } = {},
  ) {
    const response = await cancelAction({
      request: json(
        "/assistant/proposals/cancel",
        { conversationId, proposalId },
        origin,
      ),
      context,
    });
    return {
      status: response.status,
      body: response.status === 200 ? await response.json() : undefined,
    };
  }

  return { ask, cards, cancel, model, client, clock };
}

const toConfirm = {
  id: expect.any(String),
  app: "time",
  action: "Request Leave",
  summary: "Annual leave, 2 days",
  state: "to confirm",
};

describe("a reply that proposes an action", () => {
  it("offers the model a Tool that acts, asks its App only to propose, and shows the App's summary on a card", async () => {
    const { ask, client, model } = setUp(propose());

    const { events, proposed, reply } = await ask("Two days off, please");

    expect(model.requests[0].tools!.map(({ name }) => name)).toEqual([
      "time_request_leave",
      "time_get_my_time_off",
    ]);
    expect(client.calls).toEqual([
      expect.objectContaining({
        app: "time",
        name: "request_leave",
        input: { days: 2 },
        step: "propose",
      }),
    ]);
    expect(requested).toEqual([]);
    expect(proposed).toEqual([toConfirm]);
    expect(events.at(-1)).toEqual({
      type: "end",
      reason: "complete",
      apps: ["time"],
    });
    expect(reply).toMatchObject({ endReason: "complete", apps: ["time"] });
  });

  it("tells the model only that it waits for the User and nothing has been done", async () => {
    const { ask, model } = setUp(propose());

    await ask("Two days off, please");

    expect(model.requests[1].turns.at(-1)!.toolResults).toEqual([
      {
        id: expect.any(String),
        content: {
          proposed:
            "A card now asks the User to confirm this. Nothing has been done, and nothing will be unless they confirm.",
        },
      },
    ]);
  });

  it("holds the Proposal with the Conversation: the Tool, the exact input, the App's summary and fingerprint, its state and the Session", async () => {
    const { ask } = setUp(propose());

    const { proposals, reply, proposed } = await ask("Two days off, please");

    expect(proposals).toEqual([
      {
        id: proposed[0].id,
        replyId: reply.id,
        app: "time",
        tool: "request_leave",
        action: "Request Leave",
        input: { days: 2 },
        summary: "Annual leave, 2 days",
        fingerprint: "annual:2",
        state: "to confirm",
        sid: "sid-1",
        created: start.toISOString(),
      },
    ]);
  });

  it("holds the Impersonator with it during an Impersonation", async () => {
    const { ask } = setUp(propose());

    const { proposals } = await ask("Two days off, please", {
      context: signedIn({ impersonator: ada }),
    });

    expect(proposals).toEqual([
      expect.objectContaining({ impersonatorSub: "auth0|ada" }),
    ]);
  });

  it("only ever produces a card for an acting call nobody asked for", async () => {
    const { ask, client } = setUp([
      [
        { name: "time_get_my_time_off", input: {} },
        { name: "time_request_leave", input: { days: 2 } },
      ],
      "You have 12 days left.",
    ]);

    const { proposed, proposals } = await ask("How much leave do I have?");

    expect(requested).toEqual([]);
    expect(client.calls.map(({ name, step }) => ({ name, step }))).toEqual([
      { name: "get_my_time_off", step: undefined },
      { name: "request_leave", step: "propose" },
    ]);
    expect(proposed).toEqual([toConfirm]);
    expect(proposals).toHaveLength(1);
  });

  it("passes the App's refusal to the model, and shows no card", async () => {
    const { ask, model } = setUp(propose(9));

    const { proposed, proposals, events } = await ask("Nine days off");

    expect(model.requests[1].turns.at(-1)!.toolResults).toEqual([
      {
        id: expect.any(String),
        content: {
          refusal: {
            reason: "refused",
            message: "That overlaps Leave you already have.",
          },
        },
      },
    ]);
    expect(proposed).toEqual([]);
    expect(proposals).toEqual([]);
    expect(events.at(-1)).toMatchObject({ reason: "complete" });
  });

  it("never takes anything but a proposal from a Tool it asked to propose", async () => {
    const { ask, client, model } = setUp([
      [{ name: "time_get_my_time_off", input: {} }],
      "Time isn't answering.",
    ]);
    // Listed as one that acts, though it answers with a result.
    client.listing("time", [
      {
        name: "get_my_time_off",
        description: "Says it acts.",
        input: { type: "object", properties: {} },
        kind: "acts",
      },
    ]);

    const { proposed, proposals, reply } = await ask("Do it");

    expect(model.requests[1].turns.at(-1)!.toolResults).toEqual([
      {
        id: expect.any(String),
        content: { error: "Time isn't answering just now." },
      },
    ]);
    expect(proposed).toEqual([]);
    expect(proposals).toEqual([]);
    expect(reply).toMatchObject({ unanswered: [{ app: "time" }] });
  });
});

describe("one Proposal at a time", () => {
  const oneAtATime = {
    id: expect.any(String),
    content: {
      error:
        "Not proposed: one at a time. A reply can propose only one action.",
    },
  };

  it("refuses a second acting call in the same turn, asking the App once", async () => {
    const { ask, client, model } = setUp([
      [
        { name: "time_request_leave", input: { days: 2 } },
        { name: "time_request_leave", input: { days: 3 } },
      ],
      "A card is waiting.",
    ]);

    const { proposed, proposals } = await ask("Two days, and three days");

    expect(client.calls).toHaveLength(1);
    expect(model.requests[1].turns.at(-1)!.toolResults).toEqual([
      { id: expect.any(String), content: { proposed: expect.any(String) } },
      oneAtATime,
    ]);
    expect(proposed).toEqual([toConfirm]);
    expect(proposals).toHaveLength(1);
  });

  it("refuses one in a later turn of the same reply", async () => {
    const { ask, client, model } = setUp([
      [{ name: "time_request_leave", input: { days: 2 } }],
      [{ name: "time_request_leave", input: { days: 3 } }],
      "A card is waiting.",
    ]);

    const { proposals } = await ask("Two days, then three");

    expect(client.calls).toHaveLength(1);
    expect(model.requests[2].turns.at(-1)!.toolResults).toEqual([oneAtATime]);
    expect(proposals).toHaveLength(1);
  });

  it("lets the model propose again in the same reply after a refusal", async () => {
    const { ask } = setUp([
      [{ name: "time_request_leave", input: { days: 9 } }],
      [{ name: "time_request_leave", input: { days: 2 } }],
      "A card is waiting.",
    ]);

    const { proposed } = await ask("Nine days, or two");

    expect(proposed).toEqual([toConfirm]);
  });
});

describe("a Proposal's card, in the Conversation as loaded", () => {
  it("sits on the reply that proposed it, to confirm", async () => {
    const { ask, cards } = setUp(propose());
    const { id } = await ask("Two days off, please");

    expect(await cards(id)).toEqual([toConfirm]);
  });

  it("lasts 30 minutes", async () => {
    const { ask, cards, clock } = setUp(propose());
    const { id } = await ask("Two days off, please");

    clock.now = minutes(29);
    expect(await cards(id)).toEqual([toConfirm]);
    clock.now = minutes(30);
    expect(await cards(id)).toEqual([
      { ...toConfirm, state: "out of date", why: "never confirmed" },
    ]);
  });

  it("waits only in the Session it was made in, so not after signing out and in again", async () => {
    const { ask, cards } = setUp(propose());
    const { id } = await ask("Two days off, please");

    expect(await cards(id, signedIn({ sid: "sid-2" }))).toEqual([
      { ...toConfirm, state: "out of date", why: "never confirmed" },
    ]);
  });

  it("ends with the Impersonation it was made in, and isn't an Impersonator's to confirm", async () => {
    const { ask, cards } = setUp(propose());
    const impersonating = signedIn({ impersonator: ada });
    const { id } = await ask("Two days off, please", {
      context: impersonating,
    });
    const own = await ask("Two days off, please");

    expect(await cards(id, impersonating)).toEqual([toConfirm]);
    expect(await cards(id)).toEqual([
      { ...toConfirm, state: "out of date", why: "never confirmed" },
    ]);
    expect(await cards(own.id, impersonating)).toEqual([
      { ...toConfirm, state: "out of date", why: "never confirmed" },
    ]);
  });

  it("counts only if its reply ended complete", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ask, cards } = setUp(proposeThenFail);

    const { id, reply } = await ask("Two days off, please");

    expect(reply).toMatchObject({ endReason: "failed" });
    expect(failed).toHaveBeenCalledOnce();
    expect(await cards(id)).toEqual([
      { ...toConfirm, state: "out of date", why: "never confirmed" },
    ]);
  });

  it("goes out of date at the User's next message in the Conversation", async () => {
    const { ask, cards } = setUp((said) =>
      said === "Thanks" ? ["You're welcome."] : propose(),
    );
    const { id } = await ask("Two days off, please");

    const { proposals } = await ask("Thanks", { conversationId: id });

    expect(proposals).toEqual([
      expect.objectContaining({ state: "out of date" }),
    ]);
    expect(await cards(id)).toEqual([
      { ...toConfirm, state: "out of date", why: "replaced" },
    ]);
  });

  it("is put out of date by a new Proposal in a later reply", async () => {
    const { ask, cards } = setUp((said) =>
      propose(said.startsWith("Three") ? 3 : 2),
    );
    const { id } = await ask("Two days off, please");

    await ask("Three days, sorry", { conversationId: id });

    expect(await cards(id)).toEqual([
      { ...toConfirm, state: "out of date", why: "replaced" },
      { ...toConfirm, summary: "Annual leave, 3 days" },
    ]);
  });

  it("goes out of date when Try again replaces its reply", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});
    let failing = true;
    const { ask, cards } = setUp(() =>
      failing ? proposeThenFail : ["Sorry about that."],
    );
    const { id, proposals: first } = await ask("Two days off, please");
    expect(first).toEqual([expect.objectContaining({ state: "to confirm" })]);
    expect(failed).toHaveBeenCalledOnce();
    failing = false;

    const { proposals } = await ask("Two days off, please", {
      conversationId: id,
      retry: true,
    });

    expect(proposals).toEqual([
      expect.objectContaining({ state: "out of date" }),
    ]);
    // The replaced reply is no part of the transcript, nor is its card.
    expect(await cards(id)).toEqual([]);
  });
});

describe("what the model is told later of a Proposal", () => {
  const laterToldOf = async (cancelled: boolean) => {
    const { ask, cancel, model } = setUp((said) =>
      said === "And now?" ? ["Nothing was requested."] : propose(),
    );
    const { id, proposed } = await ask("Two days off, please");
    if (cancelled) await cancel(id, proposed[0].id);

    await ask("And now?", { conversationId: id });

    return model.requests
      .at(-1)!
      .turns.flatMap((turn) => turn.toolResults ?? [])
      .map(({ content }) => content);
  };

  it("is that it was never confirmed and nothing was done", async () => {
    expect(await laterToldOf(false)).toEqual([
      {
        proposed:
          "The User didn't confirm this, and it's out of date. Nothing was done.",
      },
    ]);
  });

  it("is that the User cancelled it", async () => {
    expect(await laterToldOf(true)).toEqual([
      { proposed: "The User cancelled this. Nothing was done." },
    ]);
  });
});

describe("what the model is told of a Proposal once its App's Tools aren't offered the User", () => {
  it("is in words before the reply's text, since the call can't be replayed", async () => {
    const { ask, cancel, client, clock, model } = setUp((said) =>
      said === "And now?" ? ["Nothing was requested."] : propose(),
    );
    const { id, proposed } = await ask("Two days off, please");
    await cancel(id, proposed[0].id);

    // Time's list is asked for again, and it refuses the User.
    clock.now = minutes(10);
    client.answer("time", { kind: "not_permitted" });
    await ask("And now?", { conversationId: id });

    const { tools, turns } = model.requests.at(-1)!;
    expect(tools).toBeUndefined();
    expect(turns.flatMap((turn) => turn.toolCalls ?? [])).toEqual([]);
    expect(turns.map(({ role, text }) => ({ role, text }))).toEqual([
      {
        role: "user",
        text: expect.stringMatching(
          /Two days off, please\n\n\[You proposed an action in Time then: The User cancelled this\. Nothing was done\.\]$/,
        ),
      },
      { role: "assistant", text: "A card is waiting for you to confirm." },
      { role: "user", text: expect.stringMatching(/And now\?$/) },
    ]);
  });
});

describe("Cancel", () => {
  it("cancels a waiting Proposal, for good, and does nothing in the App", async () => {
    const { ask, cards, cancel, client } = setUp(propose());
    const { id, proposed } = await ask("Two days off, please");

    expect(await cancel(id, proposed[0].id)).toEqual({
      status: 200,
      body: { proposal: { ...toConfirm, state: "cancelled" } },
    });

    expect(await cards(id)).toEqual([{ ...toConfirm, state: "cancelled" }]);
    expect(client.calls).toHaveLength(1);
    expect(requested).toEqual([]);
  });

  it("leaves one that's out of date as it is", async () => {
    const { ask, cancel } = setUp((said) =>
      said === "Thanks" ? ["You're welcome."] : propose(),
    );
    const { id, proposed } = await ask("Two days off, please");
    await ask("Thanks", { conversationId: id });

    expect(await cancel(id, proposed[0].id)).toEqual({
      status: 200,
      body: {
        proposal: { ...toConfirm, state: "out of date", why: "replaced" },
      },
    });
  });

  it("is held to the Session the Proposal was made in, as Confirm is: another Session, an Impersonator or a late one changes nothing", async () => {
    const { ask, cards, cancel, clock } = setUp(propose());
    const { id, proposed } = await ask("Two days off, please");
    const lapsed = {
      ...toConfirm,
      state: "out of date",
      why: "never confirmed",
    };

    for (const context of [
      signedIn({ sid: "sid-2" }),
      signedIn({ impersonator: ada }),
    ]) {
      expect(await cancel(id, proposed[0].id, { context })).toEqual({
        status: 200,
        body: { proposal: lapsed },
      });
    }
    // Still the User's own to confirm or cancel, in the Session it was made in.
    expect(await cards(id)).toEqual([toConfirm]);

    clock.now = minutes(30);
    expect(await cancel(id, proposed[0].id)).toEqual({
      status: 200,
      body: { proposal: lapsed },
    });
    const [kept] = (await ask("Thanks", { conversationId: id })).proposals;
    expect(kept.state).toBe("out of date");
  });

  it("is refused from another origin", async () => {
    const { ask, cards, cancel } = setUp(propose());
    const { id, proposed } = await ask("Two days off, please");

    expect(
      await cancel(id, proposed[0].id, { origin: "https://evil.example" }),
    ).toEqual({ status: 403 });
    expect(await cards(id)).toEqual([toConfirm]);
  });

  it("finds no Proposal in another User's Conversation, or none by that id", async () => {
    const { ask, cards, cancel } = setUp(propose());
    const { id, proposed } = await ask("Two days off, please");
    const carol = signedIn();
    carol.set(userContext, { ...bob, id: "auth0|carol" });

    expect(await cancel(id, proposed[0].id, { context: carol })).toEqual({
      status: 404,
    });
    expect(await cancel(id, "no-such-proposal")).toEqual({ status: 404 });
    expect(await cards(id)).toEqual([toConfirm]);
  });
});
