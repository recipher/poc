import { describe, expect, it, vi } from "vitest";

import {
  createNudgeClient,
  type ConnectionHandlers,
  type NudgeStatus,
} from "./client.ts";
import type { Nudge, NudgeGrant } from "./index.ts";

const grant: NudgeGrant = {
  token: "a-token",
  url: "wss://iot.example/mqtt",
  topic: "poc/test/account",
};

/** A client on a fake connection, which the test drives. */
function setUp({ refused = false } = {}) {
  let handlers: ConnectionHandlers | undefined;
  const connect = vi.fn((_: NudgeGrant, given: ConnectionHandlers) => {
    handlers = given;
    return { close: vi.fn() };
  });
  const revalidate = vi.fn(async () => {});
  const statuses: NudgeStatus[] = [];
  const client = createNudgeClient({
    fetchGrant: async () => (refused ? undefined : grant),
    connect,
    revalidate,
    onStatus: (status) => statuses.push(status),
  });
  return {
    client,
    connect,
    revalidate,
    statuses,
    /** The connection opens, then `nudges` arrive on it. */
    async hear(...nudges: Nudge[]) {
      await vi.waitFor(() => expect(handlers).toBeDefined());
      handlers!.onConnect();
      for (const nudge of nudges) handlers!.onNudge(nudge);
    },
  };
}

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
});
