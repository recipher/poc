import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { AppTools, Unanswered, ToolsListed } from "./client.ts";
import {
  type CredentialFor,
  toolGatherer,
  type ToolListLog,
  toolListLimitMs,
  toolListWaitMs,
} from "./gather.ts";
import { fakeAppTools } from "./testing.ts";
import { defineTool } from "./tool.ts";

// A listing that outlasts a gathering's wait: the gathering goes without it,
// and the listing runs on for the ones after. The clock is Vitest's, and the
// client's stand-in is made slow or silent.

const accountApp = {
  tools: [
    defineTool({
      name: "find_accounts",
      description: "Searches and counts Accounts by name.",
      kind: "reads",
      input: z.object({}),
      output: z.object({ total: z.number() }),
      run: async () => ({ total: 1 }),
    }),
  ],
};

/** A credential that names its User, so a test can tell whose was sent. */
const credentialOf =
  (user: string): CredentialFor =>
  async (app) => ({
    kind: "credential",
    credential: `${user}-${app}`,
  });
const bob = credentialOf("bob");
const carol = credentialOf("carol");

/**
 * `client`, with every listing answered only after `ms`, or as `aborted`
 * the moment its signal ends the wait, as the real client's is.
 */
function listingAfter(client: AppTools, ms: number): AppTools {
  return {
    ...client,
    async list(app, credential, signal): Promise<ToolsListed> {
      const listed = client.list(app, credential, signal);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
        signal?.addEventListener("abort", () => resolve(), { once: true });
      });
      return signal?.aborted ? { kind: "unavailable", why: "aborted" } : listed;
    },
  };
}

function setUp({
  listingTakesMs = 0,
  offersRefused,
}: { listingTakesMs?: number; offersRefused?: boolean } = {}) {
  const client = fakeAppTools({ account: accountApp });
  const logged: string[] = [];
  const unlisted: ToolListLog[] = [];
  const gatherer = toolGatherer({
    caller: "The Assistant",
    reserved: ["account_kept"],
    offersRefused,
    apps: ["account"],
    client: listingTakesMs > 0 ? listingAfter(client, listingTakesMs) : client,
    log: (message) => logged.push(message),
    logUnlisted: (entry) => unlisted.push(entry),
  });
  /** A gathering begun now, by default Bob's. */
  const gather = (credentialFor = bob, userSub = "auth0|bob") =>
    gatherer.gather(credentialFor, userSub);
  const names = async (credentialFor = bob) =>
    (await gather(credentialFor)).tools.map(({ name }) => name);
  return { client, gatherer, gather, names, logged, unlisted };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("an App whose list of Tools takes longer than a gathering waits", () => {
  it("is left out of that gathering and known to the next, without being asked again", async () => {
    const { client, gather, names } = setUp({ listingTakesMs: 5_000 });

    const first = gather();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);
    expect(await first).toMatchObject({ tools: [], leftOut: ["account"] });

    await vi.advanceTimersByTimeAsync(5_000 - toolListWaitMs);

    expect(await names()).toEqual(["account_find_accounts"]);
    expect(client.lists).toHaveLength(1);
  });

  it("is known to be in Maintenance by the next gathering, where that's what it answered", async () => {
    const { client, gather } = setUp({ listingTakesMs: 5_000 });
    client.answer("account", { kind: "maintenance" });

    const first = gather();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);
    expect(await first).toMatchObject({
      leftOut: ["account"],
      inMaintenance: [],
    });
    await vi.advanceTimersByTimeAsync(5_000 - toolListWaitMs);

    const second = gather();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);
    expect(await second).toMatchObject({
      leftOut: ["account"],
      inMaintenance: ["account"],
    });
  });

  it("is asked afresh by the next gathering where it answered nothing to keep", async () => {
    const { client, gather, names } = setUp({ listingTakesMs: 5_000 });
    client.answer("account", {
      kind: "unavailable",
      why: "status",
      status: 502,
    });

    const first = gather();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await first).toMatchObject({ tools: [], leftOut: ["account"] });

    client.answer("account");
    const second = names();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);
    expect(await second).toEqual([]);
    expect(client.lists).toHaveLength(2);
  });

  it("has one request under way at a time, which a second gathering waits on for its own wait", async () => {
    const { client, gather, names } = setUp({ listingTakesMs: 4_000 });

    const first = gather(bob);
    await vi.advanceTimersByTimeAsync(2_000);
    const second = names(carol);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await first).toMatchObject({ tools: [], leftOut: ["account"] });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await second).toEqual(["account_find_accounts"]);
    expect(client.lists).toEqual([
      { app: "account", credential: "bob-account" },
    ]);
  });

  it("leaves a second gathering without it too, once its own wait is over", async () => {
    const { client, gather } = setUp({ listingTakesMs: 10_000 });

    void gather(bob);
    await vi.advanceTimersByTimeAsync(5_000);
    const second = gather(carol);
    await vi.advanceTimersByTimeAsync(toolListWaitMs);

    expect(await second).toMatchObject({ tools: [], leftOut: ["account"] });
    expect(client.lists).toHaveLength(1);
  });

  it("is given up on at the limit, keeping nothing, and asked again by the gathering after", async () => {
    const { client, gather } = setUp();
    client.answer("account", "never");

    void gather();
    await vi.advanceTimersByTimeAsync(toolListLimitMs - 1);
    void gather();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.lists).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    const third = gather();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);

    expect(await third).toMatchObject({ tools: [], leftOut: ["account"] });
    expect(client.lists).toHaveLength(2);
  });

  it("is asked again where the server slept past the limit, the old request's answer dropped", async () => {
    const { client, gather } = setUp({ listingTakesMs: 5_000 });

    void gather();
    await vi.advanceTimersByTimeAsync(4_000);
    // The server frozen: the clock moves on and no timer has run.
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);
    await vi.advanceTimersByTimeAsync(1_000);
    const second = gather();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);

    expect(await second).toMatchObject({ tools: [], leftOut: ["account"] });
    expect(client.lists).toHaveLength(2);
  });
});

describe("a 403 to a list of Tools that outlasted its gathering's wait", () => {
  it("is kept for nobody: the next gathering asks as its own User", async () => {
    const { client, gather } = setUp({ listingTakesMs: 5_000 });
    client.answer("account", { kind: "not_permitted" });

    void gather(bob);
    await vi.advanceTimersByTimeAsync(5_000);
    client.answer("account");
    const second = gather(carol);
    await vi.advanceTimersByTimeAsync(5_000);
    const third = await gather(carol);

    expect(await second).toMatchObject({ leftOut: ["account"], noAccess: [] });
    expect(third.noAccess).toEqual([]);
    expect(third.tools.map(({ name }) => name)).toEqual([
      "account_find_accounts",
    ]);
    expect(client.lists.map(({ credential }) => credential)).toEqual([
      "bob-account",
      "carol-account",
    ]);
  });

  it("isn't told to another User's gathering waiting on the same request", async () => {
    const { client, gather } = setUp({ listingTakesMs: 2_000 });
    client.answer("account", { kind: "not_permitted" });

    const bobs = gather(bob);
    await vi.advanceTimersByTimeAsync(1_000);
    const carols = gather(carol);
    await vi.advanceTimersByTimeAsync(1_000);

    expect((await bobs).noAccess).toEqual(["account"]);
    expect((await carols).noAccess).toEqual([]);
  });
});

describe("a caller that offers every User one list", () => {
  it("offers an App's known Tools to a User it refuses, and is told of the refusal", async () => {
    const { client, gather, gatherer } = setUp({ offersRefused: true });
    await gather(bob);
    gatherer.askAgain("account");
    client.answer("account", { kind: "not_permitted" });

    const gathered = await gather(carol);

    expect(gathered.tools.map(({ name }) => name)).toEqual([
      "account_find_accounts",
    ]);
    expect(gathered.noAccess).toEqual(["account"]);
  });
});

describe("an App that can't be asked for its list of Tools", () => {
  it("is logged and left out, the gathering going ahead", async () => {
    const { gatherer, logged } = setUp();

    const gathered = await gatherer.gather(async () => {
      throw new Error("no key");
    }, "auth0|bob");

    expect(gathered).toMatchObject({ tools: [], leftOut: ["account"] });
    expect(logged).toEqual([
      "The Assistant couldn't ask account for its Tools: Error: no key",
    ]);
  });
});

describe("a Tool that can't be offered", () => {
  it("is dropped and logged in the caller's name, the rest kept: malformed, a second of its name, one the caller keeps, or over the limit", async () => {
    const { client, names, logged } = setUp();
    const tool = (name: string) => ({
      name,
      description: "Finds.",
      input: { type: "object" },
      kind: "reads",
      carriesHolidays: false,
    });
    client.listing("account", [
      { name: "find_nothing" },
      tool("find_accounts"),
      tool("find_accounts"),
      tool("kept"),
      tool("a".repeat(57)),
      tool("a".repeat(56)),
    ]);

    expect(await names()).toEqual([
      "account_find_accounts",
      `account_${"a".repeat(56)}`,
    ]);
    expect(logged).toEqual([
      "The Assistant dropped a malformed Tool of account's.",
      "The Assistant dropped account's second Tool named find_accounts.",
      "The Assistant dropped account's Tool kept: account_kept is the Shell's own.",
      expect.stringContaining("is over 64 characters"),
    ]);
  });
});

describe("the log of a list of Tools an App didn't give", () => {
  it("holds the App, the User and how long it was waited for, for one given up on at the limit", async () => {
    const { client, gather, unlisted } = setUp();
    client.answer("account", "never");

    void gather();
    await vi.advanceTimersByTimeAsync(toolListLimitMs - 1);
    expect(unlisted).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);

    expect(unlisted).toEqual([
      { app: "account", sub: "auth0|bob", ms: 20_000, outcome: "limit" },
    ]);
  });

  it.each<[Unanswered, string]>([
    [{ kind: "not_permitted" }, "not_permitted"],
    [{ kind: "credential" }, "credential"],
    [
      { kind: "unavailable", why: "status", status: 500 },
      "unavailable: status",
    ],
    [{ kind: "unavailable", why: "network" }, "unavailable: network"],
  ])(
    "names one refused or failed by how, once, for the User whose gathering asked",
    async (as, outcome) => {
      const { client, gather, unlisted } = setUp({ listingTakesMs: 2_000 });
      client.answer("account", as);

      const bobs = gather();
      await vi.advanceTimersByTimeAsync(1_000);
      // Waiting on Bob's request: nothing more is asked or logged.
      const carols = gather(carol, "auth0|carol");
      await vi.advanceTimersByTimeAsync(1_000);
      await Promise.all([bobs, carols]);

      expect(unlisted).toEqual([
        { app: "account", sub: "auth0|bob", ms: 2_000, outcome },
      ]);
    },
  );

  it("holds nothing for a list that came, late or not, for an App in Maintenance, or for one that serves no Tools", async () => {
    const { client, gather, unlisted } = setUp({ listingTakesMs: 5_000 });

    for (const as of [
      undefined,
      { kind: "maintenance" },
      { kind: "no_such_tool" },
    ] satisfies (Unanswered | undefined)[]) {
      client.answer("account", as);
      void gather();
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    }

    expect(client.lists).toHaveLength(3);
    expect(unlisted).toEqual([]);
  });
});
