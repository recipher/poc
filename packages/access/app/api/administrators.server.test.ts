// @vitest-environment node
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import { userHeader } from "@poc/frame/next.server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ManagementClient } from "../lib/management-client.server";
import { ManagementError } from "../lib/management-client.server";
import { forAdministrators } from "./administrators.server";

const link = vi.hoisted(() => ({
  management: {} as ManagementClient | undefined,
}));

vi.mock("../lib/management.server", () => ({
  get management() {
    return link.management;
  },
}));
vi.mock("../lib/auth.server", () => ({ auth: { signOutUrl: undefined } }));

const askers = vi.hoisted(() => new Map<string, FakeAsker>());

vi.mock("../lib/fga.server", () => ({
  fga: { asker: (email: string) => askers.get(email) },
}));

// Neither has a role: FGA alone decides who uses Access.
const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
};
const bob = {
  ...alice,
  id: "bob",
  name: "Bob Okafor",
  email: "bob@example.com",
};

function request(user?: typeof alice) {
  return new Request("https://access.example/api/users/bob", {
    headers: user
      ? { [userHeader]: encodeURIComponent(JSON.stringify(user)) }
      : {},
  });
}

function call(
  handler: Parameters<typeof forAdministrators<{ id: string }>>[0],
  user: typeof alice | null = alice,
) {
  return forAdministrators<{ id: string }>(handler)(
    request(user ?? undefined),
    {
      params: Promise.resolve({ id: "auth0|bob" }),
    },
  );
}

function refusedWith(status: number) {
  return async () => {
    throw new ManagementError(status, `refused with ${status}`);
  };
}

beforeEach(() => {
  link.management = {} as ManagementClient;
  askers.set(alice.email, fakeAsker({ "app:access": ["can_view"] }));
  askers.set(bob.email, fakeAsker());
});

describe("forAdministrators", () => {
  it("hands an Administrator's request to the handler, with the User and the route's params", async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));

    const response = await call(handler);

    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledWith(expect.any(Request), {
      user: alice,
      management: link.management,
      params: { id: "auth0|bob" },
    });
  });

  it("refuses a request without a User with a 401", async () => {
    const response = await call(async () => Response.json({}), null);

    expect(response.status).toBe(401);
  });

  it("answers 503 when FGA is unavailable, never a 403", async () => {
    askers.get(alice.email)!.unavailable = true;
    const handler = vi.fn(async () => Response.json({}));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await call(handler);

    expect(response.status).toBe(503);
    expect(error).toHaveBeenCalledWith("FGA is unavailable", expect.any(Error));
    expect(await response.json()).toEqual({
      error: "FGA is unavailable: try again in a moment",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("refuses a User FGA says can't view Access with a 403, whatever they ask", async () => {
    const handler = vi.fn(async () => Response.json({}));

    const response = await call(handler, bob);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "only Administrators can use Access",
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers 503 without the Management API's link", async () => {
    link.management = undefined;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await call(async () => Response.json({}));

    expect(response.status).toBe(503);
    expect(error).toHaveBeenCalledWith(
      "Access isn't linked to the Management API",
    );
  });

  it("passes the Management API's 404 on", async () => {
    const response = await call(refusedWith(404));

    expect(response.status).toBe(404);
  });

  it.each([
    [400, 400],
    [401, 502],
    [403, 502],
    [409, 502],
    [429, 502],
    [500, 502],
    [503, 502],
  ])(
    "answers the Management API's %i as a %i, its reason in the log alone",
    async (status, answered) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await call(refusedWith(status));

      expect(response.status).toBe(answered);
      expect(await response.json()).toEqual({ error: "Auth0 refused" });
      expect(error).toHaveBeenCalledWith(
        "Auth0 refused",
        expect.objectContaining({ message: `refused with ${status}` }),
      );
    },
  );

  describe("a request that changes something", () => {
    /** A PATCH as alice, from `origin` (none if null). */
    function patch(origin: string | null, appUrl?: string) {
      if (appUrl) vi.stubEnv("APP_URL", appUrl);
      const handler = vi.fn(async () => Response.json({}));
      const headers = new Headers(request(alice).headers);
      if (origin) headers.set("Origin", origin);
      return {
        handler,
        response: forAdministrators<{ id: string }>(handler)(
          new Request("https://access.example/api/users/bob", {
            method: "PATCH",
            headers,
          }),
          { params: Promise.resolve({ id: "auth0|bob" }) },
        ),
      };
    }

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("goes through from Access's own origin", async () => {
      const { handler, response } = patch("https://access.example");

      expect((await response).status).toBe(200);
      expect(handler).toHaveBeenCalled();
    });

    it("goes through from Access's public origin, `APP_URL`'s", async () => {
      const { handler, response } = patch(
        "https://access.poc.test",
        "https://access.poc.test/",
      );

      expect((await response).status).toBe(200);
      expect(handler).toHaveBeenCalled();
    });

    it.each([
      ["another site", "https://evil.test"],
      ["no origin", null],
    ])("is refused from %s, with a 403", async (_, origin) => {
      const { handler, response } = patch(origin);

      expect((await response).status).toBe(403);
      expect(handler).not.toHaveBeenCalled();
    });

    it("is refused from the request's own origin when `APP_URL` says another", async () => {
      const { handler, response } = patch(
        "https://access.example",
        "https://access.poc.test",
      );

      expect((await response).status).toBe(403);
      expect(handler).not.toHaveBeenCalled();
    });
  });

  it("lets any other error through", async () => {
    await expect(
      call(async () => {
        throw new TypeError("a bug");
      }),
    ).rejects.toThrow("a bug");
  });
});
