import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { fakeAuth0 } from "./core/fake-auth0";
import type { SignOutRecord } from "./core/sign-out-record";
import {
  appAuth,
  type AuthOptions,
  createAuth,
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
  roles: ["administrator"],
};

const record: SignOutRecord = {
  hasEnded: async () => false,
  end: async () => {},
};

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
      roles: ["administrator"],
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
      roles: [],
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
        roles: ["administrator"],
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

  it("tells onSessionEnded the sid, for Settings to put Session ended on the Bus, and ends the Session even when that fails", async () => {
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
    roles: alice.roles,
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
      request: new Request(`${shellUrl}/auth/logout`, { method: "POST" }),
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
