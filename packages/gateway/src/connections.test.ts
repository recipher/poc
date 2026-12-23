import { describe, expect, it, vi } from "vitest";

import { connectionsOf, endConnection, endConnections } from "./connections.ts";

const gateway = "https://mcp.example.com/mcp";
const ada = "auth0|ada";

interface Grant {
  id: string;
  clientID: string;
  user_id: string;
  audience: string;
}

const grant = (id: string, over: Partial<Grant> = {}): Grant => ({
  id,
  clientID: "claude",
  user_id: ada,
  audience: gateway,
  ...over,
});

/** The Management API's grants, filtering unless told not to. */
function managementApi(grants: Grant[], { filters = true } = {}) {
  const calls: string[] = [];
  const held = [...grants];
  async function call(method: "GET" | "DELETE", path: string) {
    calls.push(`${method} ${path}`);
    const url = new URL(path, "https://tenant.auth0.test/api/v2/");
    if (method === "GET") {
      const query = url.searchParams;
      const perPage = Number(query.get("per_page"));
      const start = Number(query.get("page")) * perPage;
      return held
        .filter(
          ({ user_id, audience }) =>
            !filters ||
            (user_id === query.get("user_id") &&
              audience === query.get("audience")),
        )
        .slice(start, start + perPage);
    }
    const id = decodeURIComponent(url.pathname.split("/").pop()!);
    const index = held.findIndex((each) => each.id === id);
    if (index < 0) {
      throw Object.assign(new Error("Not found"), { status: 404 });
    }
    held.splice(index, 1);
  }
  return { call, calls, held };
}

describe("a User's Connections", () => {
  it("are their grants for the gateway, one for each External agent", async () => {
    const { call } = managementApi([
      grant("1"),
      grant("2", { clientID: "other" }),
      grant("3"),
    ]);

    expect(await connectionsOf(call, { gateway, userSub: ada })).toEqual([
      { clientId: "claude", grantIds: ["1", "3"] },
      { clientId: "other", grantIds: ["2"] },
    ]);
  });

  it("leave out another User's grants and those for anything else, even if Auth0 answers with them", async () => {
    const { call } = managementApi(
      [
        grant("bobs", { user_id: "auth0|bob" }),
        grant("api", { audience: "https://tenant.auth0.test/api/v2/" }),
        grant("slash", { audience: `${gateway}/` }),
        grant("1"),
      ],
      { filters: false },
    );

    expect(await connectionsOf(call, { gateway, userSub: ada })).toEqual([
      { clientId: "claude", grantIds: ["1"] },
    ]);
  });

  it("are read to the last page", async () => {
    const { call, calls } = managementApi(
      Array.from({ length: 101 }, (_, n) =>
        grant(String(n), { clientID: `client-${n}` }),
      ),
    );

    const connections = await connectionsOf(call, { gateway, userSub: ada });

    expect(connections).toHaveLength(101);
    expect(calls).toHaveLength(2);
  });
});

describe("ending a Connection", () => {
  it("deletes its grants and no others", async () => {
    const { call, held } = managementApi([
      grant("1"),
      grant("2"),
      grant("other", { clientID: "other" }),
    ]);

    await endConnection(call, { clientId: "claude", grantIds: ["1", "2"] });

    expect(held.map(({ id }) => id)).toEqual(["other"]);
  });

  it("goes on past a grant that's already gone", async () => {
    const { call, held } = managementApi([grant("2")]);

    await endConnection(call, { clientId: "claude", grantIds: ["1", "2"] });

    expect(held).toEqual([]);
  });

  it("throws when Auth0 refuses", async () => {
    const refused = Object.assign(new Error("Too many"), { status: 429 });

    await expect(
      endConnection(() => Promise.reject(refused), {
        clientId: "claude",
        grantIds: ["1"],
      }),
    ).rejects.toBe(refused);
  });
});

describe("ending all of a User's Connections", () => {
  it("deletes every grant of theirs for the gateway, and nothing else", async () => {
    const { call, held } = managementApi([
      grant("1"),
      grant("2", { clientID: "other" }),
      grant("api", { audience: "https://tenant.auth0.test/api/v2/" }),
      grant("bobs", { user_id: "auth0|bob" }),
    ]);

    await endConnections(call, { gateway, userSub: ada });

    expect(held.map(({ id }) => id)).toEqual(["api", "bobs"]);
  });

  it("succeeds with none left", async () => {
    const { call, calls } = managementApi([]);

    await endConnections(call, { gateway, userSub: ada });

    expect(calls).toHaveLength(1);
  });

  it("gives up on them all, and throws, when Auth0 takes over 5 seconds", async () => {
    const waiting = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(waiting.signal);
    const { call, held } = managementApi([
      grant("1"),
      grant("2", { clientID: "other" }),
    ]);
    const late = new Error("Too late");

    await expect(
      endConnections(
        async (method, path, signal) => {
          if (path === "grants/1") waiting.abort(late);
          signal!.throwIfAborted();
          return call(method, path);
        },
        { gateway, userSub: ada },
      ),
    ).rejects.toBe(late);

    expect(timeout).toHaveBeenCalledWith(5_000);
    expect(held).toHaveLength(2);
    timeout.mockRestore();
  });

  it("ends the rest when Auth0 refuses one, then throws", async () => {
    const { call, held } = managementApi([
      grant("1"),
      grant("2", { clientID: "other" }),
    ]);
    const refused = Object.assign(new Error("Too many"), { status: 429 });

    await expect(
      endConnections(
        (method, path) =>
          path === "grants/1" ? Promise.reject(refused) : call(method, path),
        { gateway, userSub: ada },
      ),
    ).rejects.toBe(refused);

    expect(held.map(({ id }) => id)).toEqual(["1"]);
  });
});
