import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeAuth0 } from "./core/fake-auth0";
import { maintenanceReader } from "./maintenance";
import type { SignOutRecord } from "./core/sign-out-record";
import {
  appAuth,
  type AuthOptions,
  createAuth,
  credentialFor,
  endSession,
  getImpersonation,
  getSid,
  getSignedInAt,
  getUser,
  shellAuth,
  userContext,
  withUser,
} from "./react-router.server";

// How React Router plugs in the core, whose behaviour `core/auth.test.ts`
// covers: its middleware and context, and the `/auth/*` route module.

const shellUrl = "https://shell.example";
const workerUrl = "https://worker.example";
const alice = {
  sub: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const record: SignOutRecord = {
  hasEnded: async () => false,
  end: async () => {},
};

afterEach(() => {
  vi.restoreAllMocks();
});

const tenant = { domain: "auth.example", shellClientId: "shell-client" };
const shellClient = {
  clientId: "shell-client",
  clientSecret: "shell-secret",
  cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
};

async function setUp(overrides: Partial<AuthOptions> = {}) {
  const auth0 = await fakeAuth0("auth.example");
  const options: AuthOptions = {
    name: "shell",
    role: { kind: "shell" },
    url: shellUrl,
    auth0: tenant,
    client: shellClient,
    signOutRecord: { name: "sign-out-record" },
    record,
    customFetch: auth0.customFetch,
    ...overrides,
  };
  return { auth0, options, auth: createAuth(options) };
}

function cookiesFrom(response: Response) {
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .join("; ");
}

/** Runs the middleware as React Router does, with a `next` for the page. */
async function runMiddleware(
  auth: ReturnType<typeof createAuth>,
  request: Request,
  url = new URL(request.url),
) {
  const context = new RouterContextProvider();
  const next = vi.fn(async () => new Response("page"));
  const response = (await auth.middleware(
    { request, context, url, pattern: "/*", params: {} },
    next,
  )) as Response;
  return { context, next, response };
}

/** Runs the maintenance middleware as React Router does. */
async function runMaintenance(
  auth: ReturnType<typeof createAuth>,
  request: Request,
  url = new URL(request.url),
) {
  const context = new RouterContextProvider();
  const next = vi.fn(async () => new Response("page"));
  const response = (await auth.maintenanceMiddleware(
    { request, context, url, pattern: "/*", params: {} },
    next,
  )) as Response;
  return { next, response };
}

describe("the middleware", () => {
  it("puts the signed-in User in context for loaders, and renders the page", async () => {
    const { auth, auth0 } = await setUp();
    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        auth0.authorize(login.headers.get("Location")!, alice, "sid-1"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });

    const { context, next, response } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/worker`, {
        headers: { Cookie: cookiesFrom(callback) },
      }),
    );

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("page");
    expect(getUser(context)).toEqual({
      id: alice.sub,
      name: alice.name,
      email: alice.email,
    });
  });

  it("puts the Session's sid in context, and none without a Session", async () => {
    const { auth, auth0 } = await setUp();
    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        auth0.authorize(login.headers.get("Location")!, alice, "sid-3"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });

    const { context } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/worker`, {
        headers: { Cookie: cookiesFrom(callback) },
      }),
    );

    expect(getSid(context)).toBe("sid-3");
    expect(getSid(new RouterContextProvider())).toBeUndefined();
  });

  it("puts when the User last signed in in context, when Auth0 said", async () => {
    const { auth, auth0 } = await setUp();
    const signedIn = async (user: typeof alice & { authTime?: number }) => {
      const login = await auth.route.loader({
        request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
      });
      const callback = await auth.route.loader({
        request: new Request(
          auth0.authorize(login.headers.get("Location")!, user, "sid-1"),
          { headers: { Cookie: cookiesFrom(login) } },
        ),
      });
      const { context } = await runMiddleware(
        auth,
        new Request(`${shellUrl}/settings`, {
          headers: { Cookie: cookiesFrom(callback) },
        }),
      );
      return getSignedInAt(context);
    };

    expect(await signedIn({ ...alice, authTime: 1_796_724_000 })).toEqual(
      new Date(1_796_724_000_000),
    );
    expect(await signedIn(alice)).toBeUndefined();
  });

  it("puts the Impersonated User in context, and the Impersonator beside it", async () => {
    const auth0 = await fakeAuth0("auth.example");
    const bob = {
      id: "auth0|bob",
      name: "Bob",
      email: "bob@example.com",
    };
    const auth = createAuth({
      ...(await setUp()).options,
      customFetch: auth0.customFetch,
      impersonatable: [bob.email],
      impersonations: {
        read: async (sid) => (sid === "sid-1" ? bob : undefined),
        start: async () => {},
        end: async () => {},
      },
      userLookup: { byEmail: async () => [] },
    });
    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        auth0.authorize(login.headers.get("Location")!, alice, "sid-1"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });

    const { context } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/worker`, {
        headers: { Cookie: cookiesFrom(callback) },
      }),
    );

    expect(getUser(context)).toEqual(bob);
    expect(getImpersonation(context)).toEqual({
      offered: false,
      impersonator: {
        id: alice.sub,
        name: alice.name,
        email: alice.email,
      },
    });
  });

  it("sends a signed-out page load to sign in, without rendering it", async () => {
    const { auth } = await setUp();

    const { next, response } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(await response.text()).toContain("/auth/login?returnTo=");
  });

  // React Router's data requests go to `<page>.data`, and its middleware's
  // `url` is the page's.
  it("reloads the document at its page for a signed-out data request", async () => {
    const { auth } = await setUp();
    const request = new Request(`${shellUrl}/worker/jobs.data?q=plumb`);

    const { next, response } = await runMiddleware(
      auth,
      request,
      new URL(`${shellUrl}/worker/jobs?q=plumb`),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/worker/jobs?q=plumb");
    expect(response.headers.get("X-Remix-Reload-Document")).toBe("true");
  });

  it("lets /auth/* through to its route", async () => {
    const { auth } = await setUp();

    const { next } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/auth/callback?code=x`),
    );

    expect(next).toHaveBeenCalled();
  });
});

describe("the middleware, for a request that isn't a read", () => {
  const links = { auth0: tenant, signOutRecord: { name: "t" }, record };

  /** Worker's sign-in, and the cookie of Alice's Session in it. */
  async function worker(isolated = false) {
    const { customFetch, authorize } = await fakeAuth0("auth.example");
    const auth = appAuth(
      "worker",
      { ...links, client: shellClient, customFetch, isolated },
      { APP_URL: `${workerUrl}/`, SHELL_URL: shellUrl },
    );
    const login = await auth.route.loader({
      request: new Request(`${workerUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        authorize(login.headers.get("Location")!, alice, "sid-1"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });
    return { auth, cookie: cookiesFrom(callback) };
  }

  /** A request with the Session, `Origin` left out when undefined. */
  function send(
    method: string,
    cookie: string,
    origin: string | undefined,
    url = `${workerUrl}/workers`,
  ) {
    return new Request(url, {
      method,
      headers: { Cookie: cookie, ...(origin && { Origin: origin }) },
    });
  }

  it.each([
    ["Shell mode", false],
    ["Isolation", true],
  ])(
    "runs one from the App's own origin, whatever host the request's URL has, in %s",
    async (_, isolated) => {
      const { auth, cookie } = await worker(isolated);

      for (const url of [undefined, "http://lambda.internal/workers"]) {
        const { next, response } = await runMiddleware(
          auth,
          send("POST", cookie, workerUrl, url),
        );

        expect(next, url).toHaveBeenCalled();
        expect(await response.text(), url).toBe("page");
      }
    },
  );

  it.each([
    ["another site's", "https://evil.example"],
    ["a sibling subdomain's", "https://other.worker.example"],
    ["the Shell's", shellUrl],
    ["a null", "null"],
    ["the own host's over http", "http://worker.example"],
    ["no", undefined],
  ])("refuses one with %s Origin, running nothing", async (_, origin) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { auth, cookie } = await worker();

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const { context, next, response } = await runMiddleware(
        auth,
        send(method, cookie, origin),
      );

      expect(response.status, method).toBe(403);
      expect(next, method).not.toHaveBeenCalled();
      expect(getSid(context), method).toBeUndefined();
    }
  });

  it("refuses one whose Origin is only its own URL's host, which isn't the public one", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { auth, cookie } = await worker();

    const { next, response } = await runMiddleware(
      auth,
      send(
        "POST",
        cookie,
        "http://lambda.internal",
        "http://lambda.internal/workers",
      ),
    );

    expect(response.status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(["GET", "HEAD", "OPTIONS"])(
    "doesn't check the Origin of a %s",
    async (method) => {
      const { auth, cookie } = await worker();

      for (const origin of ["https://evil.example", undefined]) {
        const { next } = await runMiddleware(
          auth,
          send(method, cookie, origin),
        );

        expect(next, origin).toHaveBeenCalled();
      }
    },
  );

  it("still sends a signed-out one to sign in, whatever its Origin", async () => {
    const { auth } = await worker();

    for (const origin of [workerUrl, "https://evil.example", undefined]) {
      const { next, response } = await runMiddleware(
        auth,
        send("POST", "", origin),
      );

      expect(next, origin).not.toHaveBeenCalled();
      expect(response.status, origin).toBe(302);
      expect(response.headers.get("Location"), origin).toBe("/workers");
      expect(response.headers.get("X-Remix-Reload-Document"), origin).toBe(
        "true",
      );
    }
  });
});

describe("the maintenance middleware, under Maintenance", () => {
  const links = { auth0: tenant, signOutRecord: { name: "t" }, record };
  const worker = {
    since: "2026-12-10T09:00:00Z",
    until: "2026-12-10T11:00:00Z",
    message: "Moving Worker to a new database.",
  };
  const suite = { since: "2026-12-10T08:00:00Z" };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** An App's sign-in, with `POC_MAINTENANCE` set to `value`. */
  function app(name: string, value: object, isolated = false) {
    return appAuth(
      name,
      { ...links, client: shellClient, isolated },
      {
        APP_URL: workerUrl,
        SHELL_URL: shellUrl,
        POC_MAINTENANCE: JSON.stringify(value),
      },
    );
  }

  /** The Shell's sign-in, with `POC_MAINTENANCE` set to `value`. */
  function shell(value: object) {
    return shellAuth(
      { ...links, client: shellClient, appUrls: [workerUrl] },
      { SHELL_URL: shellUrl, POC_MAINTENANCE: JSON.stringify(value) },
    );
  }

  it("answers an App's page with 503 and the maintenance page, before sending anyone to sign in", async () => {
    const { next, response } = await runMaintenance(
      app("worker", { apps: { worker } }),
      new Request(`${workerUrl}/workers`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("3600");
    expect(response.headers.get("Location")).toBeNull();
    const page = await response.text();
    expect(page).toContain("Worker is under maintenance");
    expect(page).toContain("Moving Worker to a new database.");
  });

  it("says POC_MAINTENANCE shut it, when it did", async () => {
    const { response } = await runMaintenance(
      app("worker", { apps: { worker } }),
      new Request(`${workerUrl}/workers`),
    );

    expect(await response.text()).toContain(
      "<code>POC_MAINTENANCE</code> on this server shut it",
    );
  });

  it("says nothing of POC_MAINTENANCE when the switch's parameter shut it", async () => {
    const { response } = await runMaintenance(
      createAuth({
        ...links,
        client: shellClient,
        name: "worker",
        url: workerUrl,
        role: { kind: "app", shellUrl },
        maintenance: maintenanceReader({
          fetch: async () => JSON.stringify({ apps: { worker } }),
        }),
      }),
      new Request(`${workerUrl}/workers`),
    );

    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("POC_MAINTENANCE");
  });

  it("shuts an App in Isolation too", async () => {
    const { next, response } = await runMaintenance(
      app("worker", { apps: { worker } }, true),
      new Request(`${workerUrl}/workers`),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(503);
  });

  it("shuts /auth/* and actions too", async () => {
    const auth = app("worker", { apps: { worker } });

    const login = await runMaintenance(
      auth,
      new Request(`${workerUrl}/auth/login?returnTo=%2F`),
    );
    const action = await runMaintenance(
      auth,
      new Request(`${workerUrl}/workers/new`, { method: "POST" }),
    );

    expect(login.next).not.toHaveBeenCalled();
    expect(login.response.status).toBe(503);
    expect(action.next).not.toHaveBeenCalled();
    expect(action.response.status).toBe(503);
  });

  it("answers the page's HEAD check with 503 too", async () => {
    const { next, response } = await runMaintenance(
      app("worker", { apps: { worker } }),
      new Request(`${workerUrl}/workers?q=ada`, { method: "HEAD" }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(503);
  });

  // A data request's answer must be React Router's own, or the page shows
  // an error: so it reloads the document, which gets the page.
  it("reloads the document at its page for a data request", async () => {
    const { next, response } = await runMaintenance(
      // Without its links, which it needs no more than a Session.
      appAuth(
        "worker",
        {
          auth0: undefined,
          client: undefined,
          signOutRecord: undefined,
          isolated: false,
        },
        { POC_MAINTENANCE: JSON.stringify({ apps: { worker } }) },
      ),
      new Request(`${workerUrl}/workers/jobs.data?q=plumb`),
      new URL(`${workerUrl}/workers/jobs?q=plumb`),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.headers.get("Location")).toBe("/workers/jobs?q=plumb");
    expect(response.headers.get("X-Remix-Reload-Document")).toBe("true");
  });

  it("leaves out Retry-After without an until", async () => {
    const { response } = await runMaintenance(
      app("worker", { suite }),
      new Request(`${workerUrl}/workers`),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBeNull();
  });

  it("leaves other Apps open", async () => {
    const { next, response } = await runMaintenance(
      app("account", { apps: { worker } }),
      new Request(`${workerUrl}/accounts`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(next).toHaveBeenCalledOnce();
    expect(await response.text()).toBe("page");
  });

  it("shuts every App under the suite's entry, which wins over the App's own", async () => {
    const { response } = await runMaintenance(
      app("worker", {
        suite: { ...suite, message: "Upgrading Aurora." },
        apps: { worker },
      }),
      new Request(`${workerUrl}/workers`),
    );

    expect(response.status).toBe(503);
    const page = await response.text();
    expect(page).toContain("Pock is under maintenance");
    expect(page).toContain("Upgrading Aurora.");
  });

  it("shows the Shell's own page only for the suite", async () => {
    const open = await runMaintenance(
      shell({ apps: { worker } }),
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );
    const shut = await runMaintenance(
      shell({ suite }),
      new Request(`${shellUrl}/worker`),
    );

    expect(open.next).toHaveBeenCalledOnce();
    expect(await open.response.text()).toBe("page");
    expect(shut.next).not.toHaveBeenCalled();
    expect(shut.response.status).toBe(503);
    expect(await shut.response.text()).toContain("Pock is under maintenance");
  });

  it("serves normally when POC_MAINTENANCE isn't JSON", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const auth = appAuth(
      "worker",
      { ...links, client: shellClient, isolated: false },
      { APP_URL: workerUrl, SHELL_URL: shellUrl, POC_MAINTENANCE: "on" },
    );

    const { next } = await runMaintenance(
      auth,
      new Request(`${workerUrl}/workers`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(next).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  // It's first in each root's middleware, before Isolation and framing, so
  // sign-in no longer checks the switch itself.
  it("leaves sign-in to the auth middleware, which doesn't check the switch", async () => {
    const { response } = await runMiddleware(
      app("worker", { apps: { worker } }),
      new Request(`${workerUrl}/workers`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("/auth/login?returnTo=");
  });
});

describe("the credential", () => {
  it("is signed in the Shell's loader, and an App's check turns it into the User and sid", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256", {
      extractable: true,
    });
    const { auth, auth0 } = await setUp({
      stage: "qa",
      credentialSigner: { privateKey: await exportPKCS8(privateKey) },
    });
    const worker = createAuth({
      name: "worker",
      role: { kind: "app", shellUrl },
      url: workerUrl,
      auth0: tenant,
      client: { ...shellClient, clientId: "worker-client" },
      signOutRecord: { name: "sign-out-record" },
      record,
      customFetch: auth0.customFetch,
      stage: "qa",
      credential: { publicKeys: JSON.stringify([await exportSPKI(publicKey)]) },
    });
    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        auth0.authorize(login.headers.get("Location")!, alice, "sid-1"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });
    const { context } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/worker`, {
        headers: { Cookie: cookiesFrom(callback) },
      }),
    );

    const issued = await credentialFor(context, "worker");

    if (issued.kind !== "credential") throw new Error(issued.reason);
    expect(await worker.checkCredential(issued.credential)).toEqual({
      kind: "user",
      sid: "sid-1",
      user: getUser(context),
    });
  });

  it("is refused by a package whose sign-in isn't configured", async () => {
    const { auth } = await setUp({ auth0: undefined });

    expect(await auth.checkCredential("a-credential")).toEqual({
      kind: "refused",
      reason: "not-configured",
    });
    expect(await auth.checkHomeCredential("a-credential")).toEqual({
      kind: "refused",
      reason: "not-configured",
    });
  });
});

describe("endSession", () => {
  it("ends the request's Session everywhere, recording its sid as signed out, so its next request is signed out", async () => {
    const ended = new Set<string>();
    const { auth, auth0 } = await setUp({
      record: {
        hasEnded: async (sid) => ended.has(sid),
        end: async (sid) => {
          ended.add(sid);
        },
      },
    });
    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        auth0.authorize(login.headers.get("Location")!, alice, "sid-7"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });
    const page = () =>
      new Request(`${shellUrl}/settings`, {
        headers: { Cookie: cookiesFrom(callback) },
      });
    const { context } = await runMiddleware(auth, page());

    await endSession(context);

    expect([...ended]).toEqual(["sid-7"]);
    const { next } = await runMiddleware(auth, page());
    expect(next).not.toHaveBeenCalled();
  });

  it("tells onSessionEnded the sid when endSession ends the Session, and ends it even when that fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const ended = new Set<string>();
    const told: string[] = [];
    const { auth, auth0 } = await setUp({
      record: {
        hasEnded: async (sid) => ended.has(sid),
        end: async (sid) => {
          ended.add(sid);
        },
      },
      onSessionEnded: async (sid) => {
        told.push(sid);
        throw new Error("Bus unreachable");
      },
    });
    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const callback = await auth.route.loader({
      request: new Request(
        auth0.authorize(login.headers.get("Location")!, alice, "sid-7"),
        { headers: { Cookie: cookiesFrom(login) } },
      ),
    });
    const { context } = await runMiddleware(
      auth,
      new Request(`${shellUrl}/settings`, {
        headers: { Cookie: cookiesFrom(callback) },
      }),
    );

    await expect(endSession(context)).resolves.toBe(undefined);

    expect(told).toEqual(["sid-7"]);
    expect([...ended]).toEqual(["sid-7"]);
    error.mockRestore();
  });
});

describe("withUser", () => {
  const user = {
    id: alice.sub,
    name: alice.name,
    email: alice.email,
  };

  /** Runs `withUser(use)` as root middleware after the auth middleware. */
  async function runWithUser(path: string, signedIn: boolean) {
    const use = vi.fn();
    const context = new RouterContextProvider();
    if (signedIn) context.set(userContext, user);
    const next = vi.fn(async () => new Response("page"));
    const request = new Request(`${workerUrl}${path}`);
    const response = (await withUser(use)(
      {
        request,
        context,
        url: new URL(request.url),
        pattern: "/*",
        params: {},
      },
      next,
    )) as Response;
    return { use, context, next, response };
  }

  it("hands a page's User and context to the App, then renders the page", async () => {
    const { use, context, response } = await runWithUser("/workers", true);

    expect(use).toHaveBeenCalledWith(user, context);
    expect(await response.text()).toBe("page");
  });

  it("skips /auth/*, which has no User, and lets it through", async () => {
    const { use, next } = await runWithUser("/auth/callback?code=x", false);

    expect(use).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });
});

describe("the /auth/* route module", () => {
  it("answers sign-in from its loader and sign-out from its action", async () => {
    const { auth } = await setUp();

    const login = await auth.route.loader({
      request: new Request(`${shellUrl}/auth/login?returnTo=%2F`),
    });
    const logout = await auth.route.action({
      request: new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Origin: shellUrl },
      }),
    });

    expect(new URL(login.headers.get("Location")!).origin).toBe(
      "https://auth.example",
    );
    expect(logout.status).toBe(302);
    expect(logout.headers.get("Location")).toBe(auth.signOutUrl);
  });
});

describe("a package's sign-in, from its name and links", () => {
  const links = { auth0: tenant, signOutRecord: { name: "t" }, record };

  it("gives an App its own URL, and the Shell's sign-out", () => {
    const auth = appAuth(
      "worker",
      { ...links, client: shellClient, isolated: false },
      { APP_URL: workerUrl, SHELL_URL: shellUrl },
    );

    expect(
      new URL(auth.signOutUrl!).searchParams.get("post_logout_redirect_uri"),
    ).toBe(`${shellUrl}/`);
  });

  it("gives the Shell its own URL", () => {
    const auth = shellAuth(
      { ...links, client: shellClient, appUrls: [workerUrl] },
      { SHELL_URL: shellUrl },
    );

    expect(
      new URL(auth.signOutUrl!).searchParams.get("post_logout_redirect_uri"),
    ).toBe(`${shellUrl}/`);
  });
});
