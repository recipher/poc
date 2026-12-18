import {
  credentialContext,
  impersonationContext,
  type IssuedCredential,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import { defineTool } from "@poc/tools";
import { fakeAppTools } from "@poc/tools/testing";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ConversationDetail } from "../index.ts";
import { type ReplyEvent, parseReplyEvents } from "../sse.ts";
import { fakeModel, localTable } from "../testing/index.ts";
import { conversationLoader } from "./conversations.ts";
import type { FakeStep } from "./fake-model.ts";
import { defaultLimits } from "./limits.ts";
import { repliesAction } from "./replies.ts";

// The links a reply may show as links: the server's list, sent beside the
// reply's stream and with a Conversation as it's loaded.

const { store, ready } = localTable();
beforeAll(() => ready);

const bob = { id: "auth0|bob", name: "Bob", email: "bob@example.com" };
const shellUrl = "https://poc.example";

/**
 * Worker's stand-in: its Workers, each with its link. One is named after an
 * address, as hostile text in a record might be.
 */
const workerApp = {
  tools: [
    defineTool({
      name: "find_workers",
      description: "Searches and counts Workers by name.",
      kind: "reads",
      input: z.object({ query: z.string().optional() }),
      output: z.object({
        total: z.number(),
        listLink: z.string(),
        workers: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            link: z.string(),
            account: z.object({ name: z.string(), link: z.string() }),
          }),
        ),
      }),
      run: async () => ({
        total: 2,
        listLink: "/worker?q=kenji",
        workers: [
          {
            id: "w1",
            name: "Kenji Watanabe",
            link: "/worker/workers/w1",
            account: { name: "Brightside Homes", link: "/account/accounts/a1" },
          },
          {
            id: "w2",
            name: "/worker/workers/w2/archive",
            link: "/worker/workers/w2",
            account: { name: "Brightside Homes", link: "/account/accounts/a1" },
          },
        ],
      }),
    }),
  ],
};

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

function setUp(steps: FakeStep[]) {
  /** The Apps in Bob's navigation now, by slug. */
  const seen = {
    apps: ["home", "worker", "account", "settings"],
    fails: false,
  };
  const options = {
    store,
    limits: defaultLimits,
    shellUrl,
    navigation: async () => {
      if (seen.fails) throw new Error("No navigation");
      return seen.apps;
    },
  };
  const action = repliesAction({
    ...options,
    model: fakeModel({ reply: steps }),
    tools: { apps: ["worker"], client: fakeAppTools({ worker: workerApp }) },
    logToolCall: () => {},
  });
  const loader = conversationLoader(options);

  /** Bob's message, replied to its end: each list of links the stream sent. */
  async function ask(
    text: string,
    {
      conversationId,
      app = "worker",
      location = "/",
    }: { conversationId?: string; app?: string; location?: string } = {},
  ) {
    const response = await action({
      request: new Request(`${shellUrl}/assistant/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: shellUrl },
        body: JSON.stringify({
          text,
          app,
          location,
          pageTitle: "Workers",
          ...(conversationId && { conversationId }),
        }),
      }),
      context: signedIn(),
    });
    expect(response.status).toBe(200);
    const events: ReplyEvent[] = [];
    for await (const event of parseReplyEvents(response.body!)) {
      events.push(event);
    }
    return {
      id: (events[0] as { id: string }).id,
      events,
      sent: events.flatMap((event) =>
        event.type === "links" ? [event.links] : [],
      ),
    };
  }

  /** The Conversation as the panel loads it. */
  async function load(id: string) {
    const response = await loader({
      request: new Request(`${shellUrl}/assistant/conversations/${id}`),
      context: signedIn(),
      params: { id },
    });
    return (await response.json()) as ConversationDetail;
  }
  return { ask, load, seen };
}

const roots = ["/home", "/worker", "/account", "/settings"];

describe("the links a reply may show", () => {
  it("are the roots of the Apps in the User's navigation and the Location they wrote from, sent before any text", async () => {
    const { ask } = setUp(["Look in [Worker](/worker)."]);

    const { events, sent } = await ask("Where are the Workers?", {
      location: "/workers/w9?tab=notes",
    });

    expect(sent).toEqual([[...roots, "/worker/workers/w9?tab=notes"]]);
    expect(events.map((event) => event.type).slice(0, 3)).toEqual([
      "conversation",
      "links",
      "text",
    ]);
  });

  it("gain each link a Tool returned, sent again once its calls are answered", async () => {
    const { ask } = setUp([
      [{ name: "worker_find_workers", input: {} }],
      "[Kenji Watanabe](/worker/workers/w1) is at [Brightside Homes](/account/accounts/a1).",
    ]);

    const { events, sent } = await ask("Who is Kenji?");

    expect(sent).toEqual([
      roots,
      [
        ...roots,
        "/worker?q=kenji",
        "/worker/workers/w1",
        "/account/accounts/a1",
        "/worker/workers/w2",
      ],
    ]);
    const types = events.map((event) => event.type);
    expect(types.lastIndexOf("links")).toBeLessThan(types.indexOf("text"));
    expect(types.lastIndexOf("links")).toBeGreaterThan(types.indexOf("lookup"));
  });

  it("come with a Conversation each time it's loaded, the links of its earlier replies' Tools among them", async () => {
    const { ask, load } = setUp([
      [{ name: "worker_find_workers", input: {} }],
      "[Kenji Watanabe](/worker/workers/w1)",
    ]);
    const { id } = await ask("Who is Kenji?");
    const { sent } = await ask("And where is that?", {
      conversationId: id,
      app: "account",
      location: "/accounts",
    });

    const all = [
      ...roots,
      "/account/accounts",
      "/worker?q=kenji",
      "/worker/workers/w1",
      "/account/accounts/a1",
      "/worker/workers/w2",
    ];
    // The second reply's first list already holds the first reply's.
    expect(sent[0]).toEqual(all);
    expect((await load(id)).links).toEqual(all);
  });

  it("never hold another site, a mailto address or a Shell address no Tool returned, whatever the model writes, and the reply is saved as written", async () => {
    const hostile =
      "[the docs](https://evil.example/?q=secret) [mail us](mailto:a@evil.example) [Archive](/worker/workers/w2/archive) [Kenji](/worker/workers/w1)";
    const { ask, load } = setUp([
      [{ name: "worker_find_workers", input: {} }],
      hostile,
    ]);

    const { id, sent } = await ask("Who is Kenji?");

    const detail = await load(id);
    for (const links of [...sent, detail.links]) {
      expect(links).not.toContain("https://evil.example/?q=secret");
      expect(links).not.toContain("mailto:a@evil.example");
      // A Worker's name isn't a link, though it reads like one.
      expect(links).not.toContain("/worker/workers/w2/archive");
    }
    expect(detail.links).toContain("/worker/workers/w1");
    expect(detail.messages.at(-1)!.text).toBe(hostile);
  });

  it("lose every link into an App the User has since lost", async () => {
    const { ask, load, seen } = setUp([
      [{ name: "worker_find_workers", input: {} }],
      "[Kenji Watanabe](/worker/workers/w1)",
    ]);
    const { id } = await ask("Who is Kenji?", { location: "/workers" });
    expect((await load(id)).links).toContain("/worker/workers/w1");

    seen.apps = ["home", "account", "settings"];

    expect((await load(id)).links).toEqual([
      "/home",
      "/account",
      "/settings",
      "/account/accounts/a1",
    ]);
  });

  it("are none while the navigation can't be read, and the reply and the Conversation still come", async () => {
    const { ask, load, seen } = setUp(["Look in [Worker](/worker)."]);
    seen.fails = true;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const { id, events, sent } = await ask("Where are the Workers?");
    const detail = await load(id);
    logged.mockRestore();

    expect(sent).toEqual([]);
    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });
    expect(detail.links).toEqual([]);
    expect(detail.messages).toHaveLength(2);
  });
});
