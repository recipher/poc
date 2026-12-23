import type { Client } from "@modelcontextprotocol/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { emailClaim } from "@poc/auth/core/email-claim";
import type { Unanswered } from "@poc/tools/client";

import { alice, frontDoor, protocols } from "./testing.ts";

type FrontDoor = Awaited<ReturnType<typeof frontDoor>>;

/** The front door, with Alice's client connected through it. */
async function connected(
  options?: Parameters<typeof frontDoor>[0],
  protocol?: keyof typeof protocols,
) {
  const door = await frontDoor(options);
  const token = await door.auth0.token();
  return { ...door, ...(await door.connect(token, protocol)), token };
}

const call = (client: Client, name: string, input = {}) =>
  client.callTool({ name, arguments: input });
const findWorkers = (client: Client, input?: object) =>
  call(client, "worker_find_workers", input);

const names = async (client: Client) =>
  (await client.listTools()).tools.map(({ name }) => name);

/** A tool error in these words. */
const toolError = (text: string | RegExp) => ({
  isError: true,
  content: [{ type: "text", text: expect.stringMatching(text) }],
});
const result = { content: [{ text: expect.stringContaining('"total":1') }] };

const calls = ({ logged }: Pick<FrontDoor, "logged">) =>
  logged.filter((line) => line.event === "tool_call");
const swapLines = ({ logged }: Pick<FrontDoor, "logged">) =>
  logged.filter((line) => line.event === "token_swap");

afterEach(() => vi.useRealTimers());

describe.each(Object.keys(protocols) as (keyof typeof protocols)[])(
  "an External agent's Tools, in the %s protocol",
  (protocol) => {
    it("are every App's that read, as the App describes them, marked so", async () => {
      const { client } = await connected({}, protocol);

      const { tools } = await client.listTools();

      expect(tools.map(({ name }) => name)).toEqual([
        "worker_find_workers",
        "account_find_accounts",
        "holidays_find_holidays",
      ]);
      expect(tools[0]).toMatchObject({
        description: "Finds workers.",
        inputSchema: {
          type: "object",
          properties: { query: { type: "string" } },
        },
        annotations: { readOnlyHint: true },
      });
    });

    it("run in their App, with a full address for each link and nothing else changed", async () => {
      const { client, apps } = await connected({}, protocol);

      const workers = await findWorkers(client, { query: "/worker/x" });
      const accounts = await call(client, "account_find_accounts");

      expect(workers).toMatchObject({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              total: 1,
              found: [
                {
                  name: "The /worker/x",
                  link: "https://platform.example.com/worker/workers/1",
                },
              ],
            }),
          },
        ],
      });
      expect(workers.isError).toBeFalsy();
      expect(accounts).toMatchObject({
        content: [
          {
            text: expect.stringContaining(
              "https://platform.example.com/account/accounts/1",
            ),
          },
        ],
      });
      // No step, so nothing was proposed or done.
      expect(apps.calls).toEqual([
        {
          app: "worker",
          name: "find_workers",
          input: { query: "/worker/x" },
          credential: expect.any(String),
        },
        {
          app: "account",
          name: "find_accounts",
          input: {},
          credential: expect.any(String),
        },
      ]);
    });
  },
);

describe("a Tool that isn't offered", () => {
  it.each([
    ["one that acts", "worker_archive_worker"],
    ["one that doesn't say whether it acts", "account_says_nothing"],
    ["one no App has", "worker_find_nothing"],
    ["one of no App's", "open_page"],
  ])("is neither listed nor runnable: %s", async (_, name) => {
    const { client, apps } = await connected();
    apps.listing("account", [
      {
        name: "says_nothing",
        description: "Does something.",
        input: { type: "object" },
      },
    ]);

    expect(await names(client)).not.toContain(name);
    expect(await call(client, name)).toMatchObject(
      toolError("That tool is no longer offered."),
    );
    expect(apps.calls).toEqual([]);
  });

  it("is one its App has made act since it was listed: nothing is proposed", async () => {
    const { client, apps, logged } = await connected();
    apps.listing("worker", [
      {
        name: "archive_worker",
        description: "Archives a Worker.",
        input: { type: "object" },
        kind: "reads",
      },
    ]);

    expect(await call(client, "worker_archive_worker")).toMatchObject(
      toolError("That tool is no longer offered."),
    );
    expect(apps.calls).toMatchObject([{ name: "archive_worker" }]);
    expect(apps.calls[0]).not.toHaveProperty("step");
    expect(calls({ logged })).toMatchObject([{ outcome: "no_such_tool" }]);
  });

  it("is each that carries Holidays' data, once the setting leaves them out", async () => {
    const { client, apps } = await connected({ withoutHolidays: true });

    expect(await names(client)).toEqual([
      "worker_find_workers",
      "account_find_accounts",
    ]);
    expect(await call(client, "holidays_find_holidays")).toMatchObject(
      toolError("That tool is no longer offered."),
    );
    expect(apps.calls).toEqual([]);
  });
});

describe("what goes wrong", () => {
  it.each<[string, Unanswered, string]>([
    [
      "an App that refuses the User",
      { kind: "not_permitted" },
      "The User doesn't have access to Worker.",
    ],
    [
      "an App in Maintenance",
      { kind: "maintenance" },
      "Worker is down for maintenance.",
    ],
    [
      "an App that hasn't taken up the gateway's credential",
      { kind: "credential" },
      "Worker isn't answering just now.",
    ],
    [
      "an App that fails",
      { kind: "unavailable", why: "status", status: 500 },
      "Worker isn't answering just now.",
    ],
  ])(
    "is said in plain words, the other Apps still working: %s",
    async (_, as, text) => {
      const { client, apps } = await connected();
      // Whether its list is known, or it never gave one.
      apps.answer("worker", as);
      expect(await findWorkers(client)).toMatchObject(toolError(`^${text}$`));
      apps.answer("worker");
      await client.listTools();
      apps.answer("worker", as);
      expect(await findWorkers(client)).toMatchObject(toolError(`^${text}$`));

      expect(await names(client)).toContain("account_find_accounts");
      expect(await call(client, "account_find_accounts")).toMatchObject(result);
    },
  );

  it("is said of an App that never answers, once the wait is over", async () => {
    const { client, apps, logged } = await connected({
      waits: { listMs: 20, callMs: 20 },
    });
    await client.listTools();
    apps.answer("worker", "never");

    expect(await findWorkers(client)).toMatchObject(
      toolError("Worker isn't answering just now."),
    );
    expect(calls({ logged })).toMatchObject([
      { outcome: "unavailable: timeout" },
    ]);
  });

  it("is the App's own refusal, or what was wrong with the input", async () => {
    const { client } = await connected();

    expect(await findWorkers(client, { query: "nobody" })).toMatchObject(
      toolError("No such record among those the User can see."),
    );
    expect(await findWorkers(client, { query: 7 })).toMatchObject(
      toolError(/The input doesn't fit: .*query/s),
    );
  });

  it("is a result too large to read", async () => {
    const { client } = await connected();

    expect(
      await findWorkers(client, { query: "x".repeat(17_000) }),
    ).toMatchObject(toolError("too much to read"));
  });
});

describe("the list of Tools", () => {
  it("has an App that was slow to list its Tools once it answers", async () => {
    const { client, apps } = await connected({ waits: { listMs: 20 } });
    const list = apps.list.bind(apps);
    let answer = () => {};
    const slow = new Promise<void>((resolve) => (answer = resolve));
    apps.list = async (app, ...rest) => {
      if (app === "worker") await slow;
      return list(app, ...rest);
    };

    expect(await names(client)).not.toContain("worker_find_workers");
    answer();
    await vi.waitFor(async () =>
      expect(await names(client)).toContain("worker_find_workers"),
    );
    // Not asked again: the one request was waited on.
    expect(apps.lists.filter(({ app }) => app === "worker")).toHaveLength(1);
  });

  it("is the same for a User an App refuses, who is told so when they call", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { client, apps } = await connected();
    const all = await names(client);
    // Past the five minutes a list is kept, and inside the token's ten.
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    apps.answer("worker", { kind: "not_permitted" });

    expect(await names(client)).toEqual(all);
    expect(await findWorkers(client)).toMatchObject(
      toolError("The User doesn't have access to Worker."),
    );
  });
});

describe("the User, to an App", () => {
  it("is who the swapped token names, and Claude's own token never reaches one", async () => {
    const { client, apps, auth0, provedBy, tokenIn, token } = await connected();

    await client.listTools();
    await findWorkers(client);

    const [call] = apps.calls;
    expect(await provedBy(call)).toEqual({
      kind: "user",
      from: "gateway",
      user: { id: alice.sub, name: alice.email, email: alice.email },
    });
    const asked = [...apps.lists, ...apps.calls];
    expect(asked).toHaveLength(4);
    for (const { credential } of asked) {
      expect(tokenIn(credential)).toBe(auth0.swaps[0].to);
      expect(credential).not.toContain(token);
    }
    // Each addressed to its one App.
    expect(await provedBy({ ...call, app: "account" })).toMatchObject({
      kind: "refused",
    });
  });

  it("is each token's own, however close together they call", async () => {
    const { auth0, apps, connect, fga, provedBy } = await frontDoor();
    const bob = { sub: "auth0|bob", email: "bob@example.com" };
    fga.listed.push(bob.email);
    const alices = await connect(await auth0.token());
    const bobs = await connect(
      await auth0.token({ sub: bob.sub, [emailClaim]: bob.email }),
    );

    await Promise.all([
      findWorkers(alices.client, { query: "alice" }),
      findWorkers(bobs.client, { query: "bob" }),
    ]);

    for (const { app, credential, input } of apps.calls) {
      const { query } = input as { query: string };
      expect(await provedBy({ app, credential })).toMatchObject({
        user: { email: `${query}@example.com` },
      });
    }
    expect(apps.calls).toHaveLength(2);
  });
});

describe("a swapped token", () => {
  it("is used again for the same token alone", async () => {
    const { client, auth0, connect } = await connected();
    await client.listTools();
    await findWorkers(client);
    await findWorkers(client);
    expect(auth0.swaps).toHaveLength(1);

    // The same User's next token, once Claude has renewed it.
    const renewed = await auth0.token({ jti: "renewed" });
    await findWorkers((await connect(renewed)).client);

    expect(auth0.swaps).toHaveLength(2);
    expect(auth0.swaps[1].from).toBe(renewed);
  });

  it("isn't used in the last 30 seconds before its own expiry, so its App can still check it", async () => {
    // On a whole second, as a token's times are.
    vi.useFakeTimers({ toFake: ["Date"], now: 1_800_000_000_000 });
    const { client, auth0, apps, provedBy } = await connected();
    auth0.swappedSeconds = 120;
    await findWorkers(client);

    vi.setSystemTime(Date.now() + 89_000);
    await findWorkers(client);
    expect(auth0.swaps).toHaveLength(1);

    vi.setSystemTime(Date.now() + 1_000);
    await findWorkers(client);

    expect(auth0.swaps).toHaveLength(2);
    expect(await provedBy(apps.calls[2])).toMatchObject({ kind: "user" });
  });

  it("isn't used past the expiry of the token it was swapped from", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { auth0, connect } = await frontDoor();
    const exp = Math.floor(Date.now() / 1000) + 60;
    const { client } = await connect(await auth0.token({ exp }));
    await findWorkers(client);
    expect(auth0.swaps).toHaveLength(1);

    // Within the seconds two clocks may differ, so the token is still taken.
    vi.setSystemTime((exp + 2) * 1000);
    auth0.refuseSwap = () =>
      Response.json({ error: "invalid_grant" }, { status: 403 });

    expect(await findWorkers(client)).toMatchObject(toolError("sign-in"));
    // And past those, nobody's.
    vi.setSystemTime((exp + 10) * 1000);
    await expect(findWorkers(client)).rejects.toThrow();
  });

  it.each<[string, () => Response, string]>([
    [
      "refuses",
      () =>
        Response.json(
          { error: "access_denied", error_description: "user is blocked" },
          { status: 403 },
        ),
      "status 403: access_denied",
    ],
    [
      "fails",
      () => new Response("<h1>Oops</h1>", { status: 502 }),
      "status 502",
    ],
    ["answers nonsense", () => Response.json({}), "unreadable"],
    [
      "can't be reached",
      () => {
        throw new TypeError("fetch failed");
      },
      "network",
    ],
  ])(
    "isn't had where Auth0 %s, which is said plainly and tried afresh ten seconds later",
    async (_, refuse, failure) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const { client, auth0, apps, logged } = await connected();
      const refuseSwap = vi.fn(refuse);
      auth0.refuseSwap = refuseSwap;

      const told = await findWorkers(client);

      expect(told).toMatchObject(toolError("sign-in"));
      expect(JSON.stringify(told)).not.toMatch(/blocked|Oops|fetch/);
      expect([...apps.lists, ...apps.calls]).toEqual([]);
      // Asked once, however many calls, or Apps in a listing, want it.
      await client.listTools();
      expect(await findWorkers(client)).toMatchObject(toolError("sign-in"));
      expect(refuseSwap).toHaveBeenCalledOnce();
      expect(swapLines({ logged })).toEqual([
        { event: "token_swap", ms: expect.any(Number), failure },
      ]);

      auth0.refuseSwap = undefined;
      vi.setSystemTime(Date.now() + 10_000);
      expect(await findWorkers(client)).toMatchObject(result);
    },
  );

  it("that Auth0 won't give one token is still swapped for another", async () => {
    const { auth0, connect, client } = await connected();
    auth0.refuseSwap = () => new Response(null, { status: 403 });
    await findWorkers(client);
    auth0.refuseSwap = undefined;
    const { client: next } = await connect(await auth0.token({ jti: "next" }));

    expect(await findWorkers(next)).toMatchObject(result);
  });

  it("is asked for by nobody for ten seconds once Auth0 says there were too many, though one already had is used", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { auth0, connect, client } = await connected();
    await findWorkers(client);
    const refuseSwap = vi.fn(() => new Response(null, { status: 429 }));
    auth0.refuseSwap = refuseSwap;
    const [second, third] = await Promise.all(
      ["second", "third"].map(async (jti) =>
        connect(await auth0.token({ jti })),
      ),
    );

    await findWorkers(second.client);
    expect(await findWorkers(third.client)).toMatchObject(toolError("sign-in"));
    expect(refuseSwap).toHaveBeenCalledOnce();
    expect(await findWorkers(client)).toMatchObject(result);

    auth0.refuseSwap = undefined;
    vi.setSystemTime(Date.now() + 10_000);
    expect(await findWorkers(third.client)).toMatchObject(result);
  });

  it("that Auth0 stops giving is said to be the sign-in's doing, not the App's", async () => {
    const { auth0, connect, client, logged } = await connected();
    await client.listTools();
    auth0.refuseSwap = () => new Response(null, { status: 429 });
    const { client: next } = await connect(await auth0.token({ jti: "next" }));

    expect(await findWorkers(next)).toMatchObject(toolError("sign-in"));
    expect(calls({ logged })).toMatchObject([{ outcome: "unswapped" }]);
  });
});

describe("the log", () => {
  it("has a line for each call: who, through what, for which Tool, and what came of it", async () => {
    const { client, logged, apps } = await connected();
    await client.listTools();
    logged.length = 0;

    await findWorkers(client);
    await findWorkers(client, { query: "nobody" });
    apps.answer("worker", { kind: "maintenance" });
    await findWorkers(client);
    await call(client, "worker_find me a secret");
    await call(client, "find_things");

    const line = {
      event: "tool_call",
      sub: alice.sub,
      agent: "claude",
      ms: expect.any(Number),
    };
    const worker = { ...line, app: "worker", tool: "find_workers" };
    expect(logged).toEqual([
      { ...worker, outcome: "result", rows: 1 },
      { ...worker, outcome: "not_found" },
      { ...worker, outcome: "maintenance" },
      { ...worker, tool: "unnamed", outcome: "not_offered" },
      { ...line, tool: "find_things", outcome: "not_offered" },
    ]);
  });

  it("has a swap's duration alone, and each list that didn't come", async () => {
    const { client, logged, apps } = await connected();
    apps.answer("account", { kind: "credential" });

    await client.listTools();

    expect(logged).toEqual([
      { event: "token_swap", ms: expect.any(Number) },
      {
        event: "tool_list",
        app: "account",
        sub: alice.sub,
        ms: expect.any(Number),
        outcome: "credential",
      },
    ]);
  });
});

describe("a token, an input and a result", () => {
  it("reach no log, and no token reaches an answer", async () => {
    const door = await connected();
    const { auth0, connect, request, apps, logged, client, token } = door;
    const post = (authorization: string, body: string) =>
      request("/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization,
        },
        body,
      });

    await client.listTools();
    await findWorkers(client, { query: "Kenji" });
    await findWorkers(client, { query: "nobody" });
    await findWorkers(client, { query: ["Kenji"] });
    await call(client, `worker_${token}`);
    const previous = await connect(token, "previous");
    await findWorkers(previous.client, { query: "Kenji" });
    apps.answer("worker", { kind: "unavailable", why: "network" });
    await findWorkers(client, { query: "Kenji" });
    // Auth0 quoting the token back.
    const other = await auth0.token({ jti: "other" });
    auth0.refuseSwap = () =>
      Response.json(
        { error: other, error_description: other },
        { status: 400 },
      );
    const refused = await connect(other);
    await findWorkers(refused.client, { query: "Kenji" });
    const unscoped = await auth0.token({ scope: "other" });
    const plain = [
      await post(`Bearer ${unscoped}`, "{}"),
      await post(`Bearer ${token}`, `{"token": "${token}"`),
    ];

    const log = JSON.stringify(logged);
    const seen = [
      log,
      ...door.answers,
      ...previous.answers,
      ...refused.answers,
      ...(await Promise.all(
        plain.map(
          async (response) =>
            JSON.stringify([...response.headers]) + (await response.text()),
        ),
      )),
    ].join("\n");
    expect(seen).toContain("The Kenji");
    expect(log).not.toMatch(/Kenji|nobody|workers\/1/);
    const credentials = [...apps.lists, ...apps.calls].map(
      ({ credential }) => credential,
    );
    const tokens = [token, other, unscoped, auth0.swaps[0].to, ...credentials];
    for (const each of tokens) {
      for (const part of each.split(".").slice(1)) {
        expect(seen).not.toContain(part);
      }
    }
  });
});
