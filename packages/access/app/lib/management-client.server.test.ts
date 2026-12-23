// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  managementClient,
  ManagementError,
  searchQuery,
} from "./management-client.server";
import { fakeAuth0Tenant } from "../../testing/auth0";

const link = {
  domain: "tenant.example",
  clientId: "access-management",
  clientSecret: "secret",
};

/**
 * A fake Auth0 tenant behind `fetch`: hands out tokens that last
 * `expiresIn` seconds, numbered in turn, unless `token` refuses, and answers each Management API
 * call with what `api` gives.
 */
function tenant({
  expiresIn = 86_400,
  token = () => undefined,
  api = () => Response.json({}),
}: {
  expiresIn?: number;
  token?: () => Response | undefined;
  api?: (request: Request) => Response;
} = {}) {
  let issued = 0;
  const calls: Request[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      if (request.url === "https://tenant.example/oauth/token") {
        const refused = token();
        if (refused) return refused;
        issued += 1;
        return Response.json({
          access_token: `token-${issued}`,
          expires_in: expiresIn,
        });
      }
      calls.push(request);
      return api(request);
    }),
  );
  return { calls, issued: () => issued };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a Management API client", () => {
  it("asks for a client-credentials token for the tenant's Management API", async () => {
    const tokenRequests: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof globalThis.fetch>(async (input, init) => {
        const request = new Request(input, init);
        if (request.url.endsWith("/oauth/token")) {
          tokenRequests.push(await request.json());
          return Response.json({ access_token: "t", expires_in: 60 * 60 });
        }
        return Response.json({ user_id: "bob" });
      }),
    );

    await managementClient(link).getUser("bob");

    expect(tokenRequests).toEqual([
      {
        grant_type: "client_credentials",
        client_id: "access-management",
        client_secret: "secret",
        audience: "https://tenant.example/api/v2/",
      },
    ]);
  });

  it("calls with the token as a bearer, and the id encoded", async () => {
    const { calls } = tenant({ api: () => Response.json({ user_id: "x" }) });

    await managementClient(link).getUser("auth0|abc");

    expect(calls[0].url).toBe(
      "https://tenant.example/api/v2/users/auth0%7Cabc",
    );
    expect(calls[0].headers.get("Authorization")).toBe("Bearer token-1");
  });

  it("keeps its token for the calls that follow", async () => {
    const { calls, issued } = tenant();
    const client = managementClient(link);

    await client.getUser("bob");
    await client.getUser("alice");

    expect(issued()).toBe(1);
    expect(calls[1].headers.get("Authorization")).toBe("Bearer token-1");
  });

  it("gets another token a minute before the last expires", async () => {
    const { calls, issued } = tenant({ expiresIn: 3600 });
    const client = managementClient(link);
    await client.getUser("bob");

    vi.advanceTimersByTime(3600_000 - 61_000);
    await client.getUser("bob");
    expect(issued()).toBe(1);

    vi.advanceTimersByTime(2_000);
    await client.getUser("bob");
    expect(issued()).toBe(2);
    expect(calls[2].headers.get("Authorization")).toBe("Bearer token-2");
  });

  it("forgets a token the API refuses, and gets another for the next call", async () => {
    let refuse = true;
    const { issued } = tenant({
      api: () => {
        if (!refuse) return Response.json({ user_id: "bob" });
        refuse = false;
        return Response.json({ message: "Invalid token" }, { status: 401 });
      },
    });
    const client = managementClient(link);

    await expect(client.getUser("bob")).rejects.toMatchObject({ status: 401 });
    await client.getUser("bob");

    expect(issued()).toBe(2);
  });

  it("throws a refusal's status, Auth0's message and its errorCode", async () => {
    tenant({
      api: () =>
        Response.json(
          {
            statusCode: 409,
            error: "Conflict",
            message: "The user already exists.",
            errorCode: "auth0_idp_error",
          },
          { status: 409 },
        ),
    });

    const refused = managementClient(link).createUser({
      email: "ada@example.com",
      name: "Ada",
    });

    await expect(refused).rejects.toBeInstanceOf(ManagementError);
    await expect(refused).rejects.toMatchObject({
      status: 409,
      message: "The user already exists.",
      errorCode: "auth0_idp_error",
    });
  });

  it("throws a refused token's error_description", async () => {
    tenant({
      token: () =>
        Response.json(
          { error: "access_denied", error_description: "Unauthorized" },
          { status: 403 },
        ),
    });

    await expect(managementClient(link).getUser("bob")).rejects.toMatchObject({
      status: 403,
      message: "Unauthorized",
    });
  });

  it("throws the status text for a refusal without a body", async () => {
    tenant({
      api: () =>
        new Response("upstream down", {
          status: 502,
          statusText: "Bad Gateway",
        }),
    });

    await expect(managementClient(link).getUser("bob")).rejects.toMatchObject({
      status: 502,
      message: "Bad Gateway",
    });
  });
});

describe("a call given a signal", () => {
  it.each([
    ["the token", "POST", "/oauth/token"],
    ["the call", "GET", "/api/v2/grants"],
  ] as const)(
    "gives up on a stalled Auth0 once it aborts: %s",
    async (_, method, path) => {
      fakeAuth0Tenant({ domain: link.domain }).stallNext(method, path);
      const waiting = new AbortController();
      const asked = managementClient(link).call(
        "GET",
        "grants",
        waiting.signal,
      );
      const givenUp = new Error("Long enough");

      waiting.abort(givenUp);

      await expect(asked).rejects.toBe(givenUp);
    },
  );
});

describe("searching a User's Sign-ins", () => {
  /** A log entry of `type` for `user_id`, at `date`. */
  function entry(user_id: string, type: string, date: string) {
    return { log_id: `${user_id}-${type}-${date}`, user_id, type, date };
  }

  const logs = [
    entry("auth0|alice", "s", "2026-12-01T09:00:00.000Z"),
    entry("auth0|alice", "fp", "2026-12-03T09:00:00.000Z"),
    entry("auth0|alice", "ssa", "2026-12-04T09:00:00.000Z"),
    entry("auth0|alice", "slo", "2026-12-04T10:00:00.000Z"),
    entry("auth0|alice", "seacft", "2026-12-04T11:00:00.000Z"),
    entry("auth0|alice", "scp", "2026-12-04T12:00:00.000Z"),
    entry("auth0|bob", "s", "2026-12-05T09:00:00.000Z"),
    entry("auth0|alice", "f", "2026-12-02T09:00:00.000Z"),
    entry("auth0|alice", "limit_sul", "2026-12-02T10:00:00.000Z"),
  ];

  it("gives only that User's Sign-ins, newest first, with the total", async () => {
    fakeAuth0Tenant({ domain: link.domain, logs });

    const found = await managementClient(link).searchSignIns({
      userId: "auth0|alice",
      email: "alice@example.com",
      page: 0,
      perPage: 10,
    });

    expect(found.total).toBe(4);
    expect(found.logs.map(({ type, date }) => [type, date])).toEqual([
      ["fp", "2026-12-03T09:00:00.000Z"],
      ["limit_sul", "2026-12-02T10:00:00.000Z"],
      ["f", "2026-12-02T09:00:00.000Z"],
      ["s", "2026-12-01T09:00:00.000Z"],
    ]);
  });

  it("counts every failed or refused login, but not MFA or sign-up", async () => {
    const types = [
      "fu",
      "fc",
      "fco",
      "fcoa",
      "fens",
      "organization_access_denied",
      "pwd_leak",
      "limit_wc",
      "limit_mu",
      "gd_auth_failed",
      "signup_pwd_leak",
      "fs",
    ];
    fakeAuth0Tenant({
      domain: link.domain,
      logs: types.map((type, n) =>
        entry("auth0|alice", type, `2026-12-01T09:${10 + n}:00.000Z`),
      ),
    });

    const found = await managementClient(link).searchSignIns({
      userId: "auth0|alice",
      email: "alice@example.com",
      page: 0,
      perPage: 20,
    });

    expect(found.logs.map(({ type }) => type).sort()).toEqual([
      "fc",
      "fco",
      "fcoa",
      "fens",
      "fu",
      "limit_mu",
      "limit_wc",
      "organization_access_denied",
      "pwd_leak",
    ]);
  });

  it("gives the page asked for, the size asked for", async () => {
    fakeAuth0Tenant({ domain: link.domain, logs });

    const found = await managementClient(link).searchSignIns({
      userId: "auth0|alice",
      email: "alice@example.com",
      page: 1,
      perPage: 3,
    });

    expect(found).toMatchObject({ start: 3, limit: 3, length: 1, total: 4 });
    expect(found.logs.map(({ type }) => type)).toEqual(["s"]);
  });

  /**
   * An attempt by a Blocked User, as Auth0 logs it: no user id or user
   * name, only the username they typed, which log search can't query.
   */
  function blockedAttempt(username: string, date: string) {
    return {
      log_id: `blocked-${username}-${date}`,
      type: "f",
      date,
      description: "user is blocked",
      details: {
        body: { username, password: "*****" },
        error: { message: "user is blocked", oauthError: "unauthorized" },
      },
    };
  }

  it("gives the User's attempts while Blocked, by the username typed, in any case", async () => {
    fakeAuth0Tenant({
      domain: link.domain,
      logs: [
        ...logs,
        blockedAttempt("Alice@Example.com", "2026-12-06T09:00:00.000Z"),
        blockedAttempt("bob@example.com", "2026-12-06T10:00:00.000Z"),
      ],
    });

    const found = await managementClient(link).searchSignIns({
      userId: "auth0|alice",
      email: "alice@example.com",
      page: 0,
      perPage: 10,
    });

    expect(found.total).toBe(5);
    expect(found.logs.map(({ log_id }) => log_id)).toEqual([
      "blocked-Alice@Example.com-2026-12-06T09:00:00.000Z",
      "auth0|alice-fp-2026-12-03T09:00:00.000Z",
      "auth0|alice-limit_sul-2026-12-02T10:00:00.000Z",
      "auth0|alice-f-2026-12-02T09:00:00.000Z",
      "auth0|alice-s-2026-12-01T09:00:00.000Z",
    ]);
  });

  it("pages and counts only the User's, past another User's many attempts while Blocked", async () => {
    fakeAuth0Tenant({
      domain: link.domain,
      logs: [
        ...logs,
        ...Array.from({ length: 150 }, (_, n) =>
          blockedAttempt(
            "bob@example.com",
            new Date(Date.UTC(2026, 11, 6, 0, n)).toISOString(),
          ),
        ),
      ],
    });

    const found = await managementClient(link).searchSignIns({
      userId: "auth0|alice",
      email: "alice@example.com",
      page: 1,
      perPage: 3,
    });

    expect(found).toMatchObject({ start: 3, limit: 3, length: 1, total: 4 });
    expect(found.logs.map(({ type }) => type)).toEqual(["s"]);
  });

  it("throws a refusal as other calls do", async () => {
    const tenant = fakeAuth0Tenant({ domain: link.domain, logs });
    tenant.refuseNext(429, "GET", "/api/v2/logs");

    const refused = managementClient(link).searchSignIns({
      userId: "auth0|alice",
      email: "alice@example.com",
      page: 0,
      perPage: 10,
    });

    await expect(refused).rejects.toBeInstanceOf(ManagementError);
    await expect(refused).rejects.toMatchObject({ status: 429 });
  });
});

describe("searchQuery", () => {
  it("matches name or email containing the text", () => {
    expect(searchQuery("okafor")).toBe("name:*okafor* OR email:*okafor*");
  });

  it("matches the start, under three characters", () => {
    expect(searchQuery("ok")).toBe("name:ok* OR email:ok*");
  });

  it("escapes Lucene's special characters", () => {
    expect(searchQuery("a+b c")).toBe("name:*a\\+b\\ c* OR email:*a\\+b\\ c*");
  });

  it("is nothing for an empty search", () => {
    expect(searchQuery("  ")).toBeUndefined();
  });
});
