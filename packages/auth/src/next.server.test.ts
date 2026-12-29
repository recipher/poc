// @vitest-environment node
import { isolationStep, proxySteps } from "@poc/frame/next.server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeAuth0, type FakeUser } from "./core/fake-auth0";
import type { SignOutRecord } from "./core/sign-out-record";
import {
  appAuth,
  type AuthLinks,
  getImpersonation,
  getUser,
  impersonatable,
  type User,
} from "./next.server";

// How Next plugs in the core, whose behaviour `core/auth.test.ts` covers:
// the proxy's sign-in step, the User in a request header, and the `/auth/*`
// route handler.

const accessUrl = "https://access.example";
const shellUrl = "https://shell.example";
const env = { APP_URL: accessUrl, SHELL_URL: shellUrl };
const alice = {
  sub: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const record: SignOutRecord = {
  hasEnded: async () => false,
  end: async () => {},
};

/**
 * Access's proxy, its maintenance step first, then sign-in, with
 * `POC_MAINTENANCE` set to `maintenance` if given.
 */
async function setUp(
  impersonation: Partial<AuthLinks> = {},
  maintenance?: object,
) {
  const auth0 = await fakeAuth0("auth.example");
  const links: AuthLinks = {
    auth0: { domain: "auth.example", shellClientId: "shell-client" },
    client: {
      clientId: "access-client",
      clientSecret: "access-secret",
      cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
    },
    signOutRecord: { name: "sign-out-record" },
    record,
    customFetch: auth0.customFetch,
    ...impersonation,
  };
  const auth = appAuth(
    "access",
    { ...links, isolated: false },
    {
      ...env,
      ...(maintenance && { POC_MAINTENANCE: JSON.stringify(maintenance) }),
    },
  );
  const proxy = proxySteps(auth.maintenanceStep, auth.step);

  /** Signs `user` in through the route handler, returning their cookie. */
  async function signIn(user: FakeUser = alice, sid?: string) {
    const login = await auth.handler(
      new NextRequest(`${accessUrl}/auth/login?returnTo=%2F`),
    );
    const callback = await auth.handler(
      new NextRequest(
        auth0.authorize(login.headers.get("Location")!, user, sid),
        {
          headers: { Cookie: cookiesFrom(login) },
        },
      ),
    );
    return cookiesFrom(callback);
  }

  return { auth, proxy, signIn };
}

function cookiesFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
}

function request(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(`${accessUrl}${path}`, { headers });
}

/** Whether Next goes on to the route after the proxy. */
function passedThrough(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

/** The request headers the route receives after the proxy. */
function forwardedHeaders(response: Response) {
  const headers = new Headers();
  const names = response.headers.get("x-middleware-override-headers");
  for (const name of names ? names.split(",") : []) {
    headers.set(name, response.headers.get(`x-middleware-request-${name}`)!);
  }
  return headers;
}

describe("the sign-in step", () => {
  it("lets a signed-in request through, handing the route the User", async () => {
    const { proxy, signIn } = await setUp();
    const cookie = await signIn();

    const response = await proxy(request("/users", { Cookie: cookie }));

    expect(passedThrough(response)).toBe(true);
    expect(getUser(forwardedHeaders(response))).toEqual({
      id: alice.sub,
      name: alice.name,
      email: alice.email,
    });
  });
});

describe("the sign-in step, impersonating", () => {
  it("hands the route the Impersonated User", async () => {
    const bob: User = {
      id: "auth0|bob",
      name: "Bob",
      email: "bob@example.com",
    };
    const { proxy, signIn } = await setUp({
      impersonatable: impersonatable({
        env: { POC_IMPERSONATE: bob.email },
        dev: true,
      }),
      impersonations: {
        read: async (sid) => (sid === "sid-1" ? bob : undefined),
        start: async () => {},
        end: async () => {},
      },
      userLookup: { byEmail: async () => [] },
    });
    const cookie = await signIn(alice, "sid-1");

    const response = await proxy(request("/users", { Cookie: cookie }));

    expect(passedThrough(response)).toBe(true);
    expect(getUser(forwardedHeaders(response))).toEqual(bob);
    expect(getImpersonation(forwardedHeaders(response))).toEqual({
      offered: false,
      impersonator: {
        id: alice.sub,
        name: alice.name,
        email: alice.email,
      },
    });
  });

  it("hands the route no Impersonation the browser sent", async () => {
    const { proxy, signIn } = await setUp();
    const cookie = await signIn();

    const response = await proxy(
      request("/users", {
        Cookie: cookie,
        "X-Poc-Impersonation": encodeURIComponent(
          JSON.stringify({ offered: true }),
        ),
      }),
    );

    expect(getImpersonation(forwardedHeaders(response))).toEqual({
      offered: false,
    });
  });
});

describe("the sign-in step, with a forged User header", () => {
  const forged = encodeURIComponent(
    JSON.stringify({ id: "auth0|mallory", name: "Mallory", email: "m@x" }),
  );

  it("hands the route the signed-in User, not the browser's", async () => {
    const { proxy, signIn } = await setUp();
    const cookie = await signIn();

    const response = await proxy(
      request("/users", { Cookie: cookie, "X-Poc-User": forged }),
    );

    expect(getUser(forwardedHeaders(response))?.id).toBe(alice.sub);
  });

  it("still sends a signed-out request to sign in", async () => {
    const { proxy } = await setUp();

    const response = await proxy(
      request("/users", { "Sec-Fetch-Dest": "document", "X-Poc-User": forged }),
    );

    expect(passedThrough(response)).toBe(false);
    expect(await response.text()).toContain("/auth/login?returnTo=");
  });

  it("hands /auth/* no User", async () => {
    const { proxy } = await setUp();

    const response = await proxy(
      request("/auth/callback?code=x", { "X-Poc-User": forged }),
    );

    expect(passedThrough(response)).toBe(true);
    expect(getUser(forwardedHeaders(response))).toBeUndefined();
  });
});

describe("the sign-in step, signed out", () => {
  it("sends a framed page load to sign in silently", async () => {
    const { proxy } = await setUp();

    const response = await proxy(
      request("/users?q=bob", { "Sec-Fetch-Dest": "iframe" }),
    );

    const location = new URL(response.headers.get("Location")!, accessUrl);
    expect(location.pathname).toBe("/auth/login");
    expect(location.searchParams.get("prompt")).toBe("none");
    expect(location.searchParams.get("returnTo")).toBe(
      `${accessUrl}/users?q=bob`,
    );
  });

  it("answers a data request 401, for the page to reload", async () => {
    const { proxy } = await setUp();

    const response = await proxy(
      request("/api/users", { "Sec-Fetch-Dest": "empty" }),
    );

    expect(response.status).toBe(401);
  });

  it("sends a form posted as a document back to its page", async () => {
    const { proxy } = await setUp();

    const response = await proxy(
      new NextRequest(`${accessUrl}/users?q=bob`, {
        method: "POST",
        headers: { "Sec-Fetch-Dest": "iframe" },
      }),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe(`${accessUrl}/users?q=bob`);
  });
});

describe("the sign-in step, for a request that isn't a read", () => {
  /** A request to `/users` with `Origin`, left out when undefined. */
  function send(method: string, cookie: string, origin: string | undefined) {
    return new NextRequest(`${accessUrl}/users`, {
      method,
      headers: {
        "Sec-Fetch-Dest": "empty",
        ...(cookie && { Cookie: cookie }),
        ...(origin && { Origin: origin }),
      },
    });
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lets one through from Access's own origin", async () => {
    const { proxy, signIn } = await setUp();

    const response = await proxy(send("POST", await signIn(), accessUrl));

    expect(passedThrough(response)).toBe(true);
    expect(getUser(forwardedHeaders(response))?.id).toBe(alice.sub);
  });

  it.each([
    ["another site's", "https://evil.example"],
    ["a sibling subdomain's", "https://other.access.example"],
    ["the Shell's", shellUrl],
    ["a null", "null"],
    ["no", undefined],
  ])("refuses one with %s Origin", async (_, origin) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { proxy, signIn } = await setUp();
    const cookie = await signIn();

    for (const method of ["POST", "DELETE"]) {
      const response = await proxy(send(method, cookie, origin));

      expect(response.status, method).toBe(403);
      expect(passedThrough(response), method).toBe(false);
    }
  });

  it("doesn't check the Origin of a read", async () => {
    const { proxy, signIn } = await setUp();
    const cookie = await signIn();

    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const response = await proxy(
        send(method, cookie, "https://evil.example"),
      );

      expect(passedThrough(response), method).toBe(true);
    }
  });

  it("still asks a signed-out one to sign in", async () => {
    const { proxy } = await setUp();

    const response = await proxy(send("POST", "", "https://evil.example"));

    expect(response.status).toBe(401);
  });
});

describe("the proxy, under Maintenance", () => {
  const access = {
    since: "2026-12-10T09:00:00Z",
    until: "2026-12-10T10:30:00Z",
    message: "Moving FGA to a new store.",
  };
  const suite = { since: "2026-12-10T08:00:00Z" };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers a page with 503 and the maintenance page, before sending anyone to sign in", async () => {
    const { proxy } = await setUp({}, { apps: { access } });

    const response = await proxy(
      request("/users", { "Sec-Fetch-Dest": "document" }),
    );

    expect(passedThrough(response)).toBe(false);
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("1800");
    expect(response.headers.get("Location")).toBeNull();
    const page = await response.text();
    expect(page).toContain("Access is under maintenance");
    expect(page).toContain("Moving FGA to a new store.");
  });

  it("shuts a signed-in User out too", async () => {
    const open = await setUp();
    const cookie = await open.signIn();
    const { proxy } = await setUp({}, { apps: { access } });

    const response = await proxy(request("/users", { Cookie: cookie }));

    expect(response.status).toBe(503);
  });

  it("shuts data requests, /auth/* and actions too", async () => {
    const { proxy } = await setUp({}, { apps: { access } });

    const responses = await Promise.all([
      proxy(request("/api/users", { "Sec-Fetch-Dest": "empty" })),
      proxy(request("/auth/login?returnTo=%2F")),
      proxy(
        new NextRequest(`${accessUrl}/users`, {
          method: "POST",
          headers: { "Sec-Fetch-Dest": "iframe" },
        }),
      ),
    ]);

    expect(responses.map((response) => response.status)).toEqual([
      503, 503, 503,
    ]);
  });

  it("answers the page's HEAD check with 503 too", async () => {
    const { proxy } = await setUp({}, { apps: { access } });

    const response = await proxy(
      new NextRequest(`${accessUrl}/users`, { method: "HEAD" }),
    );

    expect(passedThrough(response)).toBe(false);
    expect(response.status).toBe(503);
  });

  it("is shut by the suite's entry, without Retry-After when there's no until", async () => {
    const { proxy } = await setUp({}, { suite });

    const response = await proxy(request("/users"));

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBeNull();
    expect(await response.text()).toContain("Pock is under maintenance");
  });

  it("stays open while another App is under Maintenance", async () => {
    const { proxy, signIn } = await setUp({}, { apps: { worker: access } });
    const cookie = await signIn();

    const response = await proxy(request("/users", { Cookie: cookie }));

    expect(passedThrough(response)).toBe(true);
  });

  it("answers before Isolation, which would send it to its own hostname", async () => {
    const { auth } = await setUp({}, { apps: { access } });
    const proxy = proxySteps(
      auth.maintenanceStep,
      isolationStep({
        env: { POC_ISOLATED: "1", APP_URL: accessUrl },
        dev: true,
      }),
      auth.step,
    );

    const response = await proxy(
      new NextRequest("http://localhost:5177/users", {
        headers: { Host: "localhost:5177" },
      }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Location")).toBeNull();
  });

  it("leaves sign-in to the sign-in step, which doesn't check the switch", async () => {
    const { auth } = await setUp({}, { apps: { access } });

    const response = await proxySteps(auth.step)(
      request("/users", { "Sec-Fetch-Dest": "document" }),
    );

    expect(response.status).not.toBe(503);
  });
});

describe("the Maintenance switch, for the root layout", () => {
  it("gives what's planned for Access, the suite's and its own, shutting nothing", async () => {
    const suite = { at: "2099-01-01T18:00:00Z", message: "Upgrading Aurora." };
    const own = { at: "2099-01-02T09:00:00Z" };
    const { auth, proxy } = await setUp(
      {},
      { planned: { suite, apps: { access: own } } },
    );

    expect(await auth.maintenance.plannedFor("access")).toEqual({
      suite,
      app: own,
    });
    const response = await proxy(
      request("/users", { "Sec-Fetch-Dest": "document" }),
    );
    expect(response.status).not.toBe(503);
  });
});

describe("the User header", () => {
  it("carries a name a header couldn't hold as it is", async () => {
    const { proxy, signIn } = await setUp();
    const zoe = { ...alice, name: "Zoë Łukasiewicz 李" };
    const cookie = await signIn(zoe);

    const response = await proxy(request("/", { Cookie: cookie }));

    expect(getUser(forwardedHeaders(response))?.name).toBe(zoe.name);
  });

  it("is absent from headers the proxy never saw", () => {
    expect(getUser(new Headers())).toBeUndefined();
  });
});

describe("the /auth/* route handler", () => {
  it("starts sign-in at Auth0 as the App's own client", async () => {
    const { auth } = await setUp();

    const response = await auth.handler(
      new NextRequest(`${accessUrl}/auth/login?returnTo=%2Fusers`),
    );

    const location = new URL(response.headers.get("Location")!);
    expect(location.origin).toBe("https://auth.example");
    expect(location.searchParams.get("client_id")).toBe("access-client");
  });

  it("has no /auth/logout in Shell mode", async () => {
    const { auth } = await setUp();

    const response = await auth.handler(
      new NextRequest(`${accessUrl}/auth/logout`, { method: "POST" }),
    );

    expect(response.status).toBe(404);
  });

  it("gives the Bridge the Shell's sign-out, back to the Shell's /", async () => {
    const { auth } = await setUp();

    expect(
      new URL(auth.signOutUrl!).searchParams.get("post_logout_redirect_uri"),
    ).toBe(`${shellUrl}/`);
  });
});
