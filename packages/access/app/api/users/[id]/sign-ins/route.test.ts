// @vitest-environment node
import { userHeader } from "@poc/frame/next.server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type ManagementClient,
  ManagementError,
  type ManagementLog,
} from "../../../../lib/management-client.server";
import type { SignInPage } from "../../../../lib/sign-ins";
import { GET } from "./route";

const management = vi.hoisted(() => ({
  getUser: vi.fn(),
  searchSignIns: vi.fn(),
}));

vi.mock("../../../../lib/management.server", () => ({
  management: management as unknown as ManagementClient,
}));
vi.mock("../../../../lib/auth.server", () => ({
  auth: { signOutUrl: undefined },
}));
vi.mock("../../../../lib/fga.server", async () =>
  (await import("../../../../../testing/fga")).fgaFor(["alice@example.com"]),
);

const alice = {
  id: "alice",
  name: "Alice Chen",
  email: "alice@example.com",
  roles: [],
};
const bob = { id: "bob", name: "Bob", email: "bob@example.com", roles: [] };

/**
 * `GET /api/users/<id>/sign-ins`, with `search` (`?page=…`, say), as `as`,
 * alice unless given.
 */
function signInsOf(id: string, as = alice, search = "") {
  return GET(
    new Request(
      `https://access.example/api/users/${encodeURIComponent(id)}/sign-ins${search}`,
      { headers: { [userHeader]: encodeURIComponent(JSON.stringify(as)) } },
    ),
    { params: Promise.resolve({ id }) },
  );
}

/** A log entry of `type`, with `fields`. */
function entry(type: string, fields: Partial<ManagementLog> = {}) {
  return {
    log_id: `${type}-1`,
    date: "2026-12-01T09:00:00.000Z",
    type,
    client_name: "poc-dev-shell",
    ...fields,
  } satisfies ManagementLog;
}

/** The Management API holding `logs` as Ada's Sign-ins. */
function holding(logs: ManagementLog[]) {
  management.searchSignIns.mockResolvedValue({
    start: 0,
    limit: 10,
    length: logs.length,
    total: logs.length,
    logs,
  });
}

/**
 * The Management API holding `total` Sign-ins for Ada, each page of the
 * size asked for full, or as full as the total leaves it.
 */
function holdingMany(total: number) {
  management.searchSignIns.mockImplementation(
    async ({ page, perPage }: { page: number; perPage: number }) => {
      const length = Math.max(0, Math.min(perPage, total - page * perPage));
      return {
        start: page * perPage,
        limit: perPage,
        length,
        total,
        logs: Array.from({ length }, () => entry("s")),
      };
    },
  );
}

beforeEach(() => {
  management.getUser.mockReset().mockImplementation(async (id: string) => ({
    user_id: id,
    email: "ada@example.com",
  }));
  management.searchSignIns.mockReset();
  holding([]);
});

describe("GET /api/users/<id>/sign-ins", () => {
  it("is for Administrators only", async () => {
    const response = await signInsOf("auth0|ada", bob);

    expect(response.status).toBe(403);
    expect(management.searchSignIns).not.toHaveBeenCalled();
  });

  it("gives the User's first ten Sign-ins", async () => {
    const response = await signInsOf("auth0|ada");

    expect(response.status).toBe(200);
    expect(management.searchSignIns).toHaveBeenCalledWith({
      userId: "auth0|ada",
      email: "ada@example.com",
      page: 0,
      perPage: 10,
    });
  });

  it("gives the page asked for, and how many pages there are", async () => {
    holdingMany(25);

    const response = await signInsOf("auth0|ada", alice, "?page=2");

    expect(management.searchSignIns).toHaveBeenCalledWith({
      userId: "auth0|ada",
      email: "ada@example.com",
      page: 1,
      perPage: 10,
    });
    expect(await response.json()).toMatchObject({ page: 2, pages: 3 });
  });

  it("reads a page that isn't a whole number of 1 or more as the first", async () => {
    holdingMany(25);

    const response = await signInsOf("auth0|ada", alice, "?page=nope");

    expect(await response.json()).toMatchObject({ page: 1, pages: 3 });
  });

  it("gives the last page for one past the end, asking again", async () => {
    holdingMany(25);

    const response = await signInsOf("auth0|ada", alice, "?page=7");

    expect(management.searchSignIns).toHaveBeenLastCalledWith({
      userId: "auth0|ada",
      email: "ada@example.com",
      page: 2,
      perPage: 10,
    });
    const answer = await response.json();
    expect(answer).toMatchObject({ page: 3, pages: 3 });
    expect(answer.signIns).toHaveLength(5);
  });

  it("gives one page when there are none", async () => {
    const response = await signInsOf("auth0|ada");

    expect(await response.json()).toEqual({ signIns: [], page: 1, pages: 1 });
  });

  it("gives no more pages than log search reaches, its first 1000", async () => {
    holdingMany(4321);

    const response = await signInsOf("auth0|ada", alice, "?page=500");

    expect(await response.json()).toMatchObject({ page: 100, pages: 100 });
    expect(management.searchSignIns).toHaveBeenLastCalledWith({
      userId: "auth0|ada",
      email: "ada@example.com",
      page: 99,
      perPage: 10,
    });
  });

  it("gives each's id, when it happened and that it succeeded, with no reason", async () => {
    holding([
      entry("s", {
        log_id: "90020261202103000000000000000000000000000000000001",
        date: "2026-12-02T10:30:00.000Z",
        description: "Successful login",
      }),
    ]);

    const response = await signInsOf("auth0|ada");

    expect(await response.json()).toEqual({
      signIns: [
        {
          id: "90020261202103000000000000000000000000000000000001",
          at: "2026-12-02T10:30:00.000Z",
          succeeded: true,
          reason: null,
          app: "Shell",
          ip: null,
          place: null,
          browser: null,
        },
      ],
      page: 1,
      pages: 1,
    });
  });

  it("gives Auth0's reason for each that failed", async () => {
    holding([
      entry("fp", { description: "Wrong email or password." }),
      entry("f", { description: "user is blocked" }),
      entry("limit_sul"),
    ]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns.map(({ succeeded, reason }) => [succeeded, reason])).toEqual(
      [
        [false, "Wrong email or password."],
        [false, "user is blocked"],
        [false, null],
      ],
    );
  });

  it("gives an attempt while Blocked, logged with only the username typed, as a failure with its App, place and browser", async () => {
    holding([
      entry("f", {
        description: "user is blocked",
        client_name: "poc-dev-shell",
        ip: "203.0.113.7",
        user_agent: "Edge 157.0.0 / Mac OS X 10.15.7",
        location_info: { city_name: "Leeds", country_name: "United Kingdom" },
        details: { body: { username: "Ada@Example.com" } },
      }),
    ]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns).toEqual([
      {
        id: "f-1",
        at: "2026-12-01T09:00:00.000Z",
        succeeded: false,
        reason: "user is blocked",
        app: "Shell",
        ip: "203.0.113.7",
        place: "Leeds, United Kingdom",
        browser: "Edge 157.0.0 / Mac OS X 10.15.7",
      },
    ]);
  });

  it("gives which App each was into, by the App's name", async () => {
    holding(
      ["shell", "worker", "account", "access", "service", "home"].map((name) =>
        entry("s", { client_name: `poc-dev-${name}` }),
      ),
    );

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns.map(({ app }) => app)).toEqual([
      "Shell",
      "Worker",
      "Account",
      "Access",
      "Service",
      "Home",
    ]);
  });

  it("names an App's client from any stage", async () => {
    holding([entry("s", { client_name: "poc-johnny-hall-worker" })]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns[0]?.app).toBe("Worker");
  });

  it("gives Auth0's name for a client that isn't one of the Apps", async () => {
    holding([
      entry("s", { client_name: "All Applications" }),
      entry("s", { client_name: "poc-worker" }),
    ]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns.map(({ app }) => app)).toEqual([
      "All Applications",
      "poc-worker",
    ]);
  });

  it("gives where each came from: the IP address, city and country", async () => {
    holding([
      entry("s", {
        ip: "203.0.113.7",
        location_info: { city_name: "Leeds", country_name: "United Kingdom" },
      }),
      entry("s", {
        ip: "203.0.113.8",
        location_info: { country_name: "France" },
      }),
      entry("s", { ip: "203.0.113.9", location_info: { city_name: "Lyon" } }),
      entry("s", { ip: "203.0.113.10", location_info: {} }),
      entry("s", { ip: "203.0.113.11" }),
    ]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns.map(({ ip, place }) => [ip, place])).toEqual([
      ["203.0.113.7", "Leeds, United Kingdom"],
      ["203.0.113.8", "France"],
      ["203.0.113.9", "Lyon"],
      ["203.0.113.10", null],
      ["203.0.113.11", null],
    ]);
  });

  it("gives the browser as Auth0 parsed it", async () => {
    holding([entry("s", { user_agent: "Chrome 131.0.0 / Mac OS 10.15.7" })]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns[0]?.browser).toBe("Chrome 131.0.0 / Mac OS 10.15.7");
  });

  it("gives no IP address or browser when Auth0 has none", async () => {
    holding([entry("f", { description: "Wrong email or password." })]);

    const response = await signInsOf("auth0|ada");

    const { signIns } = (await response.json()) as SignInPage;
    expect(signIns[0]).toMatchObject({ ip: null, place: null, browser: null });
  });

  it("answers 404 for an unknown User", async () => {
    management.getUser.mockRejectedValue(
      new ManagementError(404, "The user does not exist.", "inexistent_user"),
    );

    const response = await signInsOf("auth0|nobody");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: "The user does not exist.",
    });
  });
});
