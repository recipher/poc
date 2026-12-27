import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createNudgeClient,
  fetchGrant,
  type ConnectionHandlers,
  type NudgeStatus,
  maxReconnectDelay,
  reconnectDelay,
  type Visibility,
} from "./client.ts";
import type { Nudge, NudgeGrant } from "./index.ts";

const grant: NudgeGrant = {
  token: "a-token",
  url: "wss://iot.example/mqtt",
  topic: "poc/test/account",
};

/** A tab whose visibility the test sets. */
function fakeVisibility(hidden: boolean) {
  const listeners = new Set<() => void>();
  return {
    get hidden() {
      return hidden;
    },
    onChange(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: boolean) {
      hidden = next;
      for (const listener of listeners) listener();
    },
  } satisfies Visibility & { set(next: boolean): void };
}

/**
 * A client on a fake connection, which the test drives. `grants` answers
 * each token fetch in turn (`undefined` is a refusal), then `grant`.
 * `revalidate` resolves only when the test calls `settle()`.
 */
function setUp({
  refused = false,
  grants = [] as (NudgeGrant | undefined)[],
  hidden = false,
} = {}) {
  const connections: { handlers: ConnectionHandlers; close: () => void }[] = [];
  const connect = vi.fn((_: NudgeGrant, handlers: ConnectionHandlers) => {
    const connection = { handlers, close: vi.fn() };
    connections.push(connection);
    return connection;
  });
  const running: (() => void)[] = [];
  const revalidate = vi.fn(
    () => new Promise<void>((resolve) => running.push(resolve)),
  );
  const fetchGrant = vi.fn(async () =>
    grants.length ? grants.shift() : refused ? undefined : grant,
  );
  const statuses: NudgeStatus[] = [];
  const visibility = fakeVisibility(hidden);
  const client = createNudgeClient({
    fetchGrant,
    connect,
    revalidate,
    onStatus: (status) => statuses.push(status),
    visibility,
  });
  const latest = () => connections.at(-1)!.handlers;
  let opened = 0;
  return {
    client,
    connect,
    fetchGrant,
    revalidate,
    statuses,
    visibility,
    /** A new connection opens, then `nudges` arrive on it. */
    async hear(...nudges: Nudge[]) {
      await vi.waitFor(() =>
        expect(connections.length).toBeGreaterThan(opened),
      );
      opened = connections.length;
      latest().onConnect();
      for (const nudge of nudges) latest().onNudge(nudge);
    },
    /** `nudges` arrive on the open connection. */
    nudge(...nudges: Nudge[]) {
      for (const nudge of nudges) latest().onNudge(nudge);
    },
    /** The latest connection drops, as IoT drops it at an hour. */
    drop() {
      latest().onClose();
    },
    /** The running revalidation finishes. */
    async settle() {
      running.shift()?.();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const account = { kind: "account", id: "a1" } as const;
const worker = { kind: "worker", id: "w1" } as const;

describe("the Nudge client", () => {
  it("connects with a fetched token once something listens", async () => {
    const { client, connect, statuses, hear } = setUp();

    expect(connect).not.toHaveBeenCalled();
    client.listen({ kinds: ["account"] });
    await hear();

    expect(connect).toHaveBeenCalledWith(grant, expect.anything());
    expect(statuses).toEqual(["connecting", "connected"]);
  });

  it("revalidates when it hears a kind a listener shows", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"] });
    await hear(account);

    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("ignores kinds no listener shows", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"] });
    await hear(worker);

    expect(revalidate).not.toHaveBeenCalled();
  });

  it("revalidates a listener with an id only for that record", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"], id: "a1" });
    await hear({ kind: "account", id: "a2" }, worker, account);

    // Once, for a1's Nudge: neither a2's nor the other kind's.
    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("stops revalidating for a listener that's gone", async () => {
    const { client, revalidate, hear } = setUp();

    const stop = client.listen({ kinds: ["account"] });
    client.listen({ kinds: ["worker"] });
    stop();
    await hear(account);

    expect(revalidate).not.toHaveBeenCalled();
  });

  it("opens one connection however many listen", async () => {
    const { client, connect, hear } = setUp();

    client.listen({ kinds: ["account"] });
    client.listen({ kinds: ["worker"] });
    await hear();

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("doesn't connect when the token is refused", async () => {
    const { client, connect, statuses } = setUp({ refused: true });

    client.listen({ kinds: ["account"] });

    await vi.waitFor(() => expect(statuses).toContain("refused"));
    expect(connect).not.toHaveBeenCalled();
  });

  it("coalesces a burst: one revalidation runs and one waits", async () => {
    const { client, revalidate, hear, nudge, settle } = setUp();

    client.listen({ kinds: ["account"] });
    await hear(account);
    nudge(account, account, account, account);
    expect(revalidate).toHaveBeenCalledTimes(1);

    await settle();
    expect(revalidate).toHaveBeenCalledTimes(2);
    await settle();
    expect(revalidate).toHaveBeenCalledTimes(2);
  });

  it("waits while the tab is hidden, then revalidates once on showing it", async () => {
    const { client, revalidate, visibility, hear, nudge } = setUp({
      hidden: true,
    });

    client.listen({ kinds: ["account"] });
    await hear(account);
    nudge(account, account);
    expect(revalidate).not.toHaveBeenCalled();

    visibility.set(false);
    expect(revalidate).toHaveBeenCalledTimes(1);
    visibility.set(true);
    visibility.set(false);
    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("doesn't revalidate on showing the tab if nothing came while hidden", async () => {
    const { client, revalidate, visibility, hear } = setUp({ hidden: true });

    client.listen({ kinds: ["account"] });
    await hear();
    visibility.set(false);

    expect(revalidate).not.toHaveBeenCalled();
  });

  it("doesn't revalidate on first connecting within 2 s of rendering", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"], renderedAt: Date.now() - 1_900 });
    await hear();

    expect(revalidate).not.toHaveBeenCalled();
  });

  it("revalidates on first connecting more than 2 s after rendering", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"], renderedAt: Date.now() - 2_100 });
    await hear();

    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("times the first connect from when it connects, not when it listens", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"], renderedAt: Date.now() - 1_000 });
    await vi.advanceTimersByTimeAsync(1_500);
    await hear();

    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("times the first connect from the earliest render among its listeners", async () => {
    const { client, revalidate, hear } = setUp();

    client.listen({ kinds: ["account"], renderedAt: Date.now() - 2_100 });
    client.listen({ kinds: ["worker"] });
    await hear();

    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("takes a listener's page to have rendered when it starts listening", async () => {
    const { client, revalidate, hear } = setUp();

    // A client-side navigation, long after the document loaded, to a page
    // that listens.
    await vi.advanceTimersByTimeAsync(30_000);
    client.listen({ kinds: ["account"] });
    await hear();

    expect(revalidate).not.toHaveBeenCalled();
  });

  it("times a first connect after nothing listened from the new page", async () => {
    const { client, revalidate, hear, settle } = setUp();

    const stop = client.listen({
      kinds: ["account"],
      renderedAt: Date.now() - 2_100,
    });
    await hear();
    await settle();
    stop();
    await vi.advanceTimersByTimeAsync(30_000);
    client.listen({ kinds: ["account"] });
    await hear();

    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("reconnects with a fresh token when the connection drops", async () => {
    const fresh = { ...grant, token: "a-fresh-token" };
    const { client, connect, fetchGrant, hear, drop, statuses } = setUp({
      grants: [grant, fresh],
    });

    client.listen({ kinds: ["account"] });
    await hear();
    drop();
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    await hear();

    expect(fetchGrant).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenLastCalledWith(fresh, expect.anything());
    expect(statuses).toEqual([
      "connecting",
      "connected",
      "closed",
      "connecting",
      "connected",
    ]);
  });

  it("revalidates once on every reconnect", async () => {
    const { client, revalidate, hear, drop, settle } = setUp();

    client.listen({ kinds: ["account"] });
    await hear();
    for (let reconnect = 1; reconnect <= 3; reconnect++) {
      drop();
      await vi.advanceTimersByTimeAsync(reconnectDelay);
      await hear();
      expect(revalidate).toHaveBeenCalledTimes(reconnect);
      await settle();
    }
  });

  it("says why it revalidates: a reconnect, whatever Nudges it also stands for, or a Nudge", async () => {
    const { client, revalidate, hear, nudge, drop, settle, visibility } =
      setUp();
    client.listen({ kinds: ["account"] });
    await hear(account);
    expect(revalidate).toHaveBeenLastCalledWith("nudge");
    drop();
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    // While the first still runs, so this waits for it.
    await hear(account);
    await settle();
    expect(revalidate).toHaveBeenLastCalledWith("reconnect");
    await settle();

    visibility.set(true);
    nudge(account);
    visibility.set(false);
    expect(revalidate).toHaveBeenLastCalledWith("nudge");
    expect(revalidate).toHaveBeenCalledTimes(3);
  });

  it("stops reconnecting once the token is refused, as after signing out", async () => {
    const { client, connect, fetchGrant, hear, drop, statuses } = setUp({
      grants: [grant, undefined],
    });

    client.listen({ kinds: ["account"] });
    await hear();
    drop();
    await vi.advanceTimersByTimeAsync(10 * maxReconnectDelay);

    expect(fetchGrant).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("refused");
  });

  it("keeps trying when the token can't be fetched, as when offline", async () => {
    const { client, connect, fetchGrant, hear, drop } = setUp();

    client.listen({ kinds: ["account"] });
    await hear();
    fetchGrant.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    drop();
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    await vi.advanceTimersByTimeAsync(maxReconnectDelay);
    await hear();

    expect(connect).toHaveBeenCalledTimes(2);
  });

  it("backs off while connections keep failing, and resets once one opens", async () => {
    const { client, connect, hear, drop } = setUp();

    client.listen({ kinds: ["account"] });
    await hear();
    drop();
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    expect(connect).toHaveBeenCalledTimes(2);
    drop();
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    expect(connect).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    expect(connect).toHaveBeenCalledTimes(3);

    await hear();
    drop();
    await vi.advanceTimersByTimeAsync(reconnectDelay);
    expect(connect).toHaveBeenCalledTimes(4);
  });

  it("closes the connection when the last listener goes", async () => {
    const { client, connect, hear } = setUp();

    const stopAccounts = client.listen({ kinds: ["account"] });
    const stopWorkers = client.listen({ kinds: ["worker"] });
    await hear();
    stopAccounts();
    await vi.advanceTimersByTimeAsync(0);
    const [connection] = connect.mock.results.map((result) => result.value);
    expect(connection.close).not.toHaveBeenCalled();

    stopWorkers();
    await vi.advanceTimersByTimeAsync(0);
    expect(connection.close).toHaveBeenCalled();
  });

  it("stops reconnecting once nothing listens", async () => {
    const { client, connect, fetchGrant, hear, drop } = setUp();

    const stop = client.listen({ kinds: ["account"] });
    await hear();
    drop();
    stop();
    await vi.advanceTimersByTimeAsync(10 * maxReconnectDelay);

    expect(fetchGrant).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("connects again when something listens again", async () => {
    const { client, connect, revalidate, hear, nudge } = setUp();

    const stop = client.listen({ kinds: ["account"] });
    await hear();
    stop();
    await vi.advanceTimersByTimeAsync(0);
    client.listen({ kinds: ["account"] });
    await hear();
    nudge(account);

    expect(connect).toHaveBeenCalledTimes(2);
    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("keeps its connection when one page's listeners hand over to the next's", async () => {
    const { client, connect, revalidate, hear, nudge } = setUp();

    const stop = client.listen({ kinds: ["account"] });
    await hear();
    // A navigation unmounts the old page's listener and mounts the new
    // page's in one go.
    stop();
    client.listen({ kinds: ["worker"] });
    await vi.advanceTimersByTimeAsync(0);
    nudge(worker);

    const [connection] = connect.mock.results.map((result) => result.value);
    expect(connection.close).not.toHaveBeenCalled();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("doesn't reconnect once closed", async () => {
    const { client, connect, fetchGrant, hear, drop } = setUp();

    client.listen({ kinds: ["account"] });
    await hear();
    drop();
    client.close();
    await vi.advanceTimersByTimeAsync(maxReconnectDelay);

    expect(fetchGrant).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
  });
});

describe("fetchGrant", () => {
  function answering(response: Response) {
    const fetch = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("fetches the App's token route, without following redirects", async () => {
    const fetch = answering(Response.json(grant));

    await expect(fetchGrant()).resolves.toEqual(grant);
    expect(fetch).toHaveBeenCalledWith(
      "/nudges/token",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it.each([
    ["a redirect, as the auth middleware answers signed out", 302],
    ["unauthorised", 401],
    ["forbidden", 403],
    ["not found, as with no Realtime to connect to", 404],
  ])("takes %s for a refusal", async (_, status) => {
    answering(new Response(null, { status }));

    await expect(fetchGrant()).resolves.toBeUndefined();
  });

  it("takes the browser's opaque redirect for a refusal", async () => {
    // What a browser gives `redirect: "manual"`; Node gives the 302 itself.
    answering({ type: "opaqueredirect", ok: false, status: 0 } as Response);

    await expect(fetchGrant()).resolves.toBeUndefined();
  });

  it.each([500, 502, 503, 429])(
    "throws on a %i, so the client tries again",
    async (status) => {
      answering(new Response(null, { status }));

      await expect(fetchGrant()).rejects.toThrow();
    },
  );
});
