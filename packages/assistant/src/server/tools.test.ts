import type { IssuedCredential } from "@poc/auth/react-router.server";
import { defineTool } from "@poc/tools";
import type { AppTools, ToolsListed } from "@poc/tools/client";
import { fakeAppTools } from "@poc/tools/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { toolGatherer, toolListLimitMs, toolListWaitMs } from "./tools.ts";

// A listing that outlasts a reply's wait: the reply goes without it, and
// the listing runs on for the replies after. The clock is Vitest's, and
// `@poc/tools`' stand-in is made slow or silent.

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
  (user: string) =>
  async (app: string): Promise<IssuedCredential> => ({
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

function setUp({ listingTakesMs = 0 }: { listingTakesMs?: number } = {}) {
  const client = fakeAppTools({ account: accountApp });
  const logged: string[] = [];
  const gatherer = toolGatherer({
    apps: ["account"],
    client: listingTakesMs > 0 ? listingAfter(client, listingTakesMs) : client,
    log: (message) => logged.push(message),
  });
  /** A reply's gathering, begun now. */
  const gather = (credentialFor = bob) => gatherer.gather(credentialFor);
  const names = async (credentialFor = bob) =>
    (await gather(credentialFor)).tools.map(({ name }) => name);
  return { client, gatherer, gather, names, logged };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("an App whose list of Tools takes longer than a reply waits", () => {
  it("is left out of that reply and known to the next, without being asked again", async () => {
    const { client, gather, names } = setUp({ listingTakesMs: 5_000 });

    const first = gather();
    await vi.advanceTimersByTimeAsync(toolListWaitMs);
    expect(await first).toMatchObject({ tools: [], leftOut: ["account"] });

    await vi.advanceTimersByTimeAsync(5_000 - toolListWaitMs);

    expect(await names()).toEqual(["account_find_accounts"]);
    expect(client.lists).toHaveLength(1);
  });

  it("is known to be in Maintenance by the next reply, where that's what it answered", async () => {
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

  it("is asked afresh by the next reply where it answered nothing to keep", async () => {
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

  it("has one request under way at a time, which a second reply waits on for its own wait", async () => {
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

  it("leaves a second reply out too, once its own wait is over", async () => {
    const { client, gather } = setUp({ listingTakesMs: 10_000 });

    void gather(bob);
    await vi.advanceTimersByTimeAsync(5_000);
    const second = gather(carol);
    await vi.advanceTimersByTimeAsync(toolListWaitMs);

    expect(await second).toMatchObject({ tools: [], leftOut: ["account"] });
    expect(client.lists).toHaveLength(1);
  });

  it("is given up on at the limit, keeping nothing, and asked again by the reply after", async () => {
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

describe("a 403 to a list of Tools that outlasted its reply's wait", () => {
  it("is kept for nobody: the next reply asks as its own User", async () => {
    const { client, gather } = setUp({ listingTakesMs: 5_000 });
    client.answer("account", { kind: "not-permitted" });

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

  it("isn't told to another User's reply waiting on the same request", async () => {
    const { client, gather } = setUp({ listingTakesMs: 2_000 });
    client.answer("account", { kind: "not-permitted" });

    const bobs = gather(bob);
    await vi.advanceTimersByTimeAsync(1_000);
    const carols = gather(carol);
    await vi.advanceTimersByTimeAsync(1_000);

    expect((await bobs).noAccess).toEqual(["account"]);
    expect((await carols).noAccess).toEqual([]);
  });
});

describe("an App that can't be asked for its list of Tools", () => {
  it("is logged and left out, the reply going ahead", async () => {
    const { gatherer, logged } = setUp();

    const gathered = await gatherer.gather(async () => {
      throw new Error("no key");
    });

    expect(gathered).toMatchObject({ tools: [], leftOut: ["account"] });
    expect(logged).toEqual([
      "The Assistant couldn't ask account for its Tools: Error: no key",
    ]);
  });
});
