// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeAuth0Tenant, type TenantGrant } from "../../../../testing/auth0";
import { DELETE, GET as GET_CONNECTIONS } from "./connections/route";
import { GET, PATCH } from "./route";

const domain = "tenant.test";
const gateway = "https://mcp.example.com/mcp";

/** The stage's links: `Connections` only where there's a gateway. */
const resource = vi.hoisted(
  () =>
    ({
      AccessManagement: {
        domain: "tenant.test",
        clientId: "access-management",
        clientSecret: "secret",
      },
    }) as Record<string, unknown>,
);

vi.mock("sst", () => ({ Resource: resource }));
vi.mock("../../../lib/auth.server", () => ({
  auth: { signOutUrl: undefined },
}));
vi.mock("../../../lib/fga.server", async () =>
  (await import("../../../../testing/fga")).fgaFor(["alice@example.com"]),
);

const alice = {
  id: "auth0|alice",
  name: "Alice Chen",
  email: "alice@example.com",
};

/** Bob's grant to Claude for the gateway, unless told otherwise. */
const grant = (id: string, over: Partial<TenantGrant> = {}): TenantGrant => ({
  id,
  clientID: "claude",
  user_id: "auth0|bob",
  audience: gateway,
  scope: ["read:tools"],
  ...over,
});

/** The tenant, holding bob, blocked or not, and `grants`. */
function tenant(grants: TenantGrant[], { blocked = false } = {}) {
  return fakeAuth0Tenant({
    domain,
    users: [
      {
        user_id: "auth0|bob",
        email: "bob@example.com",
        name: "Bob Okafor",
        email_verified: true,
        password: "secret",
        connection: "Username-Password-Authentication",
        blocked,
      },
    ],
    grants,
  });
}

/** Asks `handler` about bob, as alice, an Administrator, unless told otherwise. */
function ask(
  handler: typeof PATCH,
  method: string,
  body?: unknown,
  { user = alice, origin = "https://access.example" } = {},
) {
  return handler(
    new Request("https://access.example/api/users/auth0%7Cbob", {
      method,
      headers: {
        Origin: origin,
        [userHeader]: encodeURIComponent(JSON.stringify(user)),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "auth0|bob" }) },
  );
}

const setBlocked = (blocked: boolean) => ask(PATCH, "PATCH", { blocked });
const connectionsRemaining = () => ask(GET_CONNECTIONS, "GET");
const endConnections = () => ask(DELETE, "DELETE");
const isBlocked = async () => (await (await ask(GET, "GET")).json()).blocked;

/** Has a call's wait for Auth0 end in a hundredth of its time. */
function hurried() {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
    timeout(ms / 100),
  );
}

const ids = (grants: TenantGrant[]) => grants.map(({ id }) => id);

beforeEach(() => {
  resource.Connections = { gateway, externalAgents: [] };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("blocking a User", () => {
  it("ends their Connections, and nothing else of theirs or anyone's, so unblocking brings none back", async () => {
    const auth0 = tenant([
      grant("1"),
      grant("2", { clientID: "other" }),
      grant("other-api", { audience: "https://other.example.com" }),
      grant("carols", { user_id: "auth0|carol" }),
    ]);

    const response = await setBlocked(true);

    expect(response.status).toBe(200);
    const answer = await response.json();
    expect(answer).toMatchObject({ id: "auth0|bob", blocked: true });
    expect(answer).not.toHaveProperty("connectionsLeft");
    expect(ids(auth0.grants)).toEqual(["other-api", "carols"]);

    await setBlocked(false);

    expect(await isBlocked()).toBe(false);
    expect(ids(auth0.grants)).toEqual(["other-api", "carols"]);
  });

  it("stands when their Connections can't be ended, saying so and logging why", async () => {
    const auth0 = tenant([grant("1")]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    auth0.refuseNext(429, "DELETE");

    const response = await setBlocked(true);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: "auth0|bob",
      blocked: true,
      connectionsLeft: true,
    });
    expect(await isBlocked()).toBe(true);
    expect(log).toHaveBeenCalledWith(
      "Couldn't end a Blocked User's Connections",
      expect.objectContaining({ status: 429 }),
    );
  });

  it.each([
    ["listing them", "GET", "/api/v2/grants"],
    ["deleting one", "DELETE", "/api/v2/grants/1"],
  ] as const)(
    "stands when Auth0 stalls %s, saying so, and trying again ends what's left",
    async (_, method, path) => {
      const auth0 = tenant([grant("1"), grant("2", { clientID: "other" })]);
      vi.spyOn(console, "error").mockImplementation(() => {});
      hurried();
      auth0.stallNext(method, path);

      const response = await setBlocked(true);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        blocked: true,
        connectionsLeft: true,
      });
      expect(await isBlocked()).toBe(true);
      expect((await endConnections()).status).toBe(204);
      expect(auth0.grants).toEqual([]);
    },
  );

  it("ends none when the block itself fails", async () => {
    const auth0 = tenant([grant("1")]);
    auth0.refuseNext(503, "PATCH");

    expect((await setBlocked(true)).status).toBe(502);

    expect(ids(auth0.grants)).toEqual(["1"]);
  });

  it("asks Auth0 for no grants on a stage without the gateway", async () => {
    delete resource.Connections;
    const auth0 = tenant([]);

    const response = await setBlocked(true);

    expect(await response.json()).toMatchObject({ blocked: true });
    expect(auth0.requests).toEqual(["PATCH /api/v2/users/auth0%7Cbob"]);
  });
});

describe("unblocking a User", () => {
  it("leaves their grants alone", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });

    await setBlocked(false);

    expect(ids(auth0.grants)).toEqual(["1"]);
  });
});

describe("ending a Blocked User's Connections again", () => {
  it("ends what was left, and succeeds when nothing is", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });

    expect((await endConnections()).status).toBe(204);
    expect(auth0.grants).toEqual([]);
    expect((await endConnections()).status).toBe(204);
  });

  it("says so and logs why when Auth0 fails again", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    auth0.refuseNext(503, "GET", "/api/v2/grants");

    const response = await endConnections();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Auth0 didn’t end them" });
    expect(log).toHaveBeenCalledWith(
      "Couldn't end a Blocked User's Connections",
      expect.objectContaining({ status: 503 }),
    );
  });

  it("says so when Auth0 stalls", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });
    vi.spyOn(console, "error").mockImplementation(() => {});
    hurried();
    auth0.stallNext("GET", "/api/v2/grants");

    expect((await endConnections()).status).toBe(502);
  });

  it.each([
    [
      "a User who isn't an Administrator",
      {
        user: { id: "auth0|carol", name: "Carol", email: "carol@example.com" },
      },
    ],
    ["another origin", { origin: "https://evil.example" }],
  ])("is refused to %s, asking Auth0 nothing", async (_, as) => {
    const auth0 = tenant([grant("1")], { blocked: true });

    const response = await ask(DELETE, "DELETE", undefined, as);

    expect(response.status).toBe(403);
    expect(auth0.requests).toEqual([]);
    expect(ids(auth0.grants)).toEqual(["1"]);
  });

  it("is refused for a User who isn't blocked, whose Connections are their own", async () => {
    const auth0 = tenant([grant("1")]);

    expect((await endConnections()).status).toBe(409);

    expect(ids(auth0.grants)).toEqual(["1"]);
  });
});

describe("checking a Blocked User's Connections", () => {
  it("says remaining is true when the Blocked User still has a grant for the gateway", async () => {
    tenant([grant("1")], { blocked: true });

    const response = await connectionsRemaining();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ remaining: true });
  });

  it("says remaining is false when none of their grants are for the gateway", async () => {
    tenant(
      [
        grant("other-api", { audience: "https://other.example.com" }),
        grant("carols", { user_id: "auth0|carol" }),
      ],
      { blocked: true },
    );

    const response = await connectionsRemaining();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ remaining: false });
  });

  it("says remaining is false without asking Auth0 for grants on a stage without the gateway", async () => {
    delete resource.Connections;
    const auth0 = tenant([grant("1")], { blocked: true });

    const response = await connectionsRemaining();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ remaining: false });
    expect(auth0.requests).toEqual(["GET /api/v2/users/auth0%7Cbob"]);
  });

  it("answers 404 for an unknown User", async () => {
    tenant([], { blocked: true });

    const response = await GET_CONNECTIONS(
      new Request(
        "https://access.example/api/users/auth0%7Cnobody/connections",
        {
          method: "GET",
          headers: {
            [userHeader]: encodeURIComponent(JSON.stringify(alice)),
          },
        },
      ),
      { params: Promise.resolve({ id: "auth0|nobody" }) },
    );

    expect(response.status).toBe(404);
  });

  it("answers 409 for a User who isn't blocked", async () => {
    const auth0 = tenant([grant("1")]);

    const response = await connectionsRemaining();

    expect(response.status).toBe(409);
    expect(auth0.requests).toEqual(["GET /api/v2/users/auth0%7Cbob"]);
  });

  it("is refused to a User who isn't an Administrator, asking Auth0 nothing", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });

    const response = await ask(GET_CONNECTIONS, "GET", undefined, {
      user: { id: "auth0|carol", name: "Carol", email: "carol@example.com" },
    });

    expect(response.status).toBe(403);
    expect(auth0.requests).toEqual([]);
  });

  it("answers 502 and logs why when Auth0 refuses", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    auth0.refuseNext(503, "GET", "/api/v2/grants");

    const response = await connectionsRemaining();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Auth0 didn’t answer" });
    expect(log).toHaveBeenCalledWith(
      "Couldn't check a Blocked User's Connections",
      expect.objectContaining({ status: 503 }),
    );
  });

  it("answers 502 when Auth0 stalls", async () => {
    const auth0 = tenant([grant("1")], { blocked: true });
    vi.spyOn(console, "error").mockImplementation(() => {});
    hurried();
    auth0.stallNext("GET", "/api/v2/grants");

    expect((await connectionsRemaining()).status).toBe(502);
  });
});
