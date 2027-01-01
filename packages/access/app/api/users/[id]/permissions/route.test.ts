// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ManagementClient,
  ManagementError,
} from "../../../../lib/management-client.server";
import {
  type Permissions,
  selfAdministratorRefusal,
} from "../../../../lib/users";
import { fakeFgaStore, type FakeFgaStore } from "../../../../../testing/fga";
import { GET, PATCH } from "./route";

const management = vi.hoisted(() => ({ getUser: vi.fn() }));
const fga = vi.hoisted(() => ({ store: undefined as unknown }));

vi.mock("../../../../lib/management.server", () => ({
  management: management as unknown as ManagementClient,
}));
vi.mock("../../../../lib/auth.server", () => ({
  auth: { signOutUrl: undefined },
}));
// Alice and Carol may use Access; only Alice may manage Administrators.
vi.mock("../../../../lib/fga.server", async () => {
  const { fgaFor } = await import("../../../../../testing/fga");
  return {
    ...fgaFor(["alice@example.com", "carol@example.com"], {
      managers: ["alice@example.com"],
    }),
    tuples: () => (fga.store as FakeFgaStore).clients,
  };
});

const alice = {
  id: "auth0|alice",
  name: "Alice Chen",
  email: "alice@example.com",
};
const carol = {
  id: "auth0|carol",
  name: "Carol",
  email: "carol@example.com",
};

const bob = {
  user_id: "auth0|bob",
  email: "Bob@Example.com",
  name: "Bob Okafor",
};

const administrator = (email: string) => ({
  user: `user:${email}`,
  relation: "administrator",
  object: "platform:poc",
});

const owner = (email: string, object: string) => ({
  user: `user:${email}`,
  relation: "owner",
  object,
});

const member = (email: string, object: string) => ({
  user: `user:${email}`,
  relation: "member",
  object,
});

let store: FakeFgaStore;

/** Builds a request to `/api/users/<id>/permissions`, as `as`. */
function request(id: string, as: typeof alice, init: RequestInit = {}) {
  return [
    new Request(
      `https://access.example/api/users/${encodeURIComponent(id)}/permissions`,
      {
        ...init,
        headers: {
          Origin: "https://access.example",
          [userHeader]: encodeURIComponent(JSON.stringify(as)),
        },
      },
    ),
    { params: Promise.resolve({ id }) },
  ] as const;
}

function permissionsOf(id: string, as = alice) {
  return GET(...request(id, as));
}

function setAdministrator(id: string, body: unknown, as = alice) {
  return PATCH(
    ...request(id, as, { method: "PATCH", body: JSON.stringify(body) }),
  );
}

beforeEach(() => {
  store = fakeFgaStore();
  fga.store = store;
  management.getUser.mockReset();
  management.getUser.mockImplementation(async (id: string) => {
    if (id === bob.user_id) return bob;
    if (id === alice.id) return { user_id: alice.id, email: alice.email };
    throw new ManagementError(404, "The user does not exist.");
  });
});

describe("GET /api/users/<id>/permissions", () => {
  it("says what a User owns, and that they're no Administrator", async () => {
    store.tuples.push(
      owner("bob@example.com", "worker:w1"),
      owner("bob@example.com", "account:a1"),
      owner("bob@example.com", "account:a2"),
      owner("someone@example.com", "account:a3"),
    );

    const response = await permissionsOf("auth0|bob");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      administrator: false,
      canManageAdministrators: true,
      owns: { workers: ["w1"], accounts: ["a1", "a2"] },
      operationsTeams: [],
    } satisfies Permissions);
  });

  it("says which Operations teams a User is a member of, and not their Payroll providers", async () => {
    store.tuples.push(
      member("bob@example.com", "operations_team:t1"),
      member("bob@example.com", "operations_team:t2"),
      member("someone@example.com", "operations_team:t3"),
      member("bob@example.com", "payroll_provider:p1"),
    );

    const permissions = (await (
      await permissionsOf("auth0|bob")
    ).json()) as Permissions;

    expect(permissions.operationsTeams).toEqual(["t1", "t2"]);
  });

  it("reads the tuples by the User's lowercased email, with higher consistency", async () => {
    await permissionsOf("auth0|bob");

    expect(store.reads).toEqual(
      expect.arrayContaining([
        {
          tuple: administrator("bob@example.com"),
          consistency: "HIGHER_CONSISTENCY",
        },
        {
          tuple: owner("bob@example.com", "worker:"),
          consistency: "HIGHER_CONSISTENCY",
        },
        {
          tuple: owner("bob@example.com", "account:"),
          consistency: "HIGHER_CONSISTENCY",
        },
        {
          tuple: member("bob@example.com", "operations_team:"),
          consistency: "HIGHER_CONSISTENCY",
        },
      ]),
    );
  });

  it("reads every page of what they own", async () => {
    const accounts = Array.from({ length: 120 }, (_, index) => `a${index}`);
    store.tuples.push(
      ...accounts.map((id) => owner("bob@example.com", `account:${id}`)),
    );

    const permissions = (await (
      await permissionsOf("auth0|bob")
    ).json()) as Permissions;

    expect(permissions.owns.accounts).toEqual(accounts);
  });

  it("says an Administrator is one", async () => {
    store.tuples.push(administrator("bob@example.com"));

    const permissions = (await (
      await permissionsOf("auth0|bob")
    ).json()) as Permissions;

    expect(permissions.administrator).toBe(true);
  });

  it("says whether the signed-in Administrator may manage Administrators", async () => {
    const permissions = (await (
      await permissionsOf("auth0|bob", carol)
    ).json()) as Permissions;

    expect(permissions.canManageAdministrators).toBe(false);
  });

  it("answers 503 when FGA is unavailable", async () => {
    store.refuse = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await permissionsOf("auth0|bob");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "FGA is unavailable: try again in a moment",
    });
    expect(error).toHaveBeenCalledWith("FGA is unavailable", expect.any(Error));
  });

  it("answers 404 for no such User", async () => {
    const response = await permissionsOf("auth0|nobody");

    expect(response.status).toBe(404);
  });
});

describe("PATCH /api/users/<id>/permissions", () => {
  it("makes a User an Administrator, by their lowercased email", async () => {
    const response = await setAdministrator("auth0|bob", {
      administrator: true,
    });

    expect(response.status).toBe(200);
    expect(store.tuples).toEqual([administrator("bob@example.com")]);
    expect(((await response.json()) as Permissions).administrator).toBe(true);
  });

  it("makes an Administrator one again, changing nothing", async () => {
    store.tuples.push(administrator("bob@example.com"));

    const response = await setAdministrator("auth0|bob", {
      administrator: true,
    });

    expect(response.status).toBe(200);
    expect(store.tuples).toEqual([administrator("bob@example.com")]);
  });

  it("removes an Administrator", async () => {
    store.tuples.push(
      administrator("bob@example.com"),
      administrator("alice@example.com"),
    );

    const response = await setAdministrator("auth0|bob", {
      administrator: false,
    });

    expect(response.status).toBe(200);
    expect(store.tuples).toEqual([administrator("alice@example.com")]);
    expect(((await response.json()) as Permissions).administrator).toBe(false);
  });

  it("removes a User who isn't one, changing nothing", async () => {
    const response = await setAdministrator("auth0|bob", {
      administrator: false,
    });

    expect(response.status).toBe(200);
    expect(store.tuples).toEqual([]);
  });

  it("refuses to make or remove yourself", async () => {
    store.tuples.push(administrator("alice@example.com"));

    const response = await setAdministrator("auth0|alice", {
      administrator: false,
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: selfAdministratorRefusal });
    expect(store.writes).toEqual([]);
  });

  it("refuses a User without can_manage_administrators", async () => {
    const response = await setAdministrator(
      "auth0|bob",
      { administrator: true },
      carol,
    );

    expect(response.status).toBe(403);
    expect(store.writes).toEqual([]);
  });

  it("grants only an existing User", async () => {
    const response = await setAdministrator("auth0|nobody", {
      administrator: true,
    });

    expect(response.status).toBe(404);
    expect(store.writes).toEqual([]);
  });

  it("answers 503 when FGA is unavailable", async () => {
    store.refuse = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await setAdministrator("auth0|bob", {
      administrator: true,
    });

    expect(response.status).toBe(503);
    expect(error).toHaveBeenCalledWith("FGA is unavailable", expect.any(Error));
  });

  it("refuses a body that doesn't say which", async () => {
    const response = await setAdministrator("auth0|bob", {});

    expect(response.status).toBe(400);
  });
});
