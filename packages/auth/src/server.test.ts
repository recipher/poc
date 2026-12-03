import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { fakeAuth0 } from "./fake-auth0";
import { type AuthOptions, createAuth, getUser } from "./server";
import type { SignOutRecord } from "./sign-out-record";

const shellUrl = "https://shell.example";

const configured: AuthOptions = {
  name: "shell",
  url: shellUrl,
  returnToOrigins: ["https://worker.example"],
  auth0: { domain: "auth.example", shellClientId: "shell-client" },
  client: {
    clientId: "shell-client",
    clientSecret: "shell-secret",
    cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
  },
  signOutRecord: { name: "sign-out-record" },
  record: inMemoryRecord(),
};

/** A sign-out record in memory, standing in for the DynamoDB table. */
function inMemoryRecord(): SignOutRecord & { ended: Set<string> } {
  const ended = new Set<string>();
  return {
    ended,
    async hasEnded(sid) {
      return ended.has(sid);
    },
    async end(sid) {
      ended.add(sid);
    },
  };
}

/**
 * The page a request is for, as React Router gives it to middleware: a data
 * request's URL without its `.data` suffix.
 */
function pageUrl(request: Request) {
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/\.data$/, "");
  return url;
}

/** Runs the middleware for a request, with a `next` that renders "page". */
async function runMiddleware(
  options: AuthOptions,
  request: Request,
  context = new RouterContextProvider(),
) {
  const next = vi.fn(async () => new Response("page"));
  const { middleware } = createAuth(options);
  const response = (await middleware(
    {
      request,
      context,
      url: pageUrl(request),
      pattern: "/*",
      params: {},
    },
    next,
  )) as Response;
  return { next, response, context };
}

describe("the middleware, signed out", () => {
  const page = `${shellUrl}/worker/jobs?q=plumb`;
  const signIn = `/auth/login?returnTo=${encodeURIComponent(page)}`;

  it("sends a top-level page load to sign in, coming back to the page", async () => {
    const { next, response } = await runMiddleware(
      configured,
      new Request(page, { headers: { "Sec-Fetch-Dest": "document" } }),
    );

    expect(next).not.toHaveBeenCalled();
    // A page, not a 302, so the browser can add the fragment, which the
    // server never sees.
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("location.hash");
    expect(html).toContain(`url=${signIn.replaceAll("&", "&amp;")}`);
  });

  it("sends a framed page load to sign in silently, coming back to the page", async () => {
    const { next, response } = await runMiddleware(
      configured,
      new Request(page, { headers: { "Sec-Fetch-Dest": "iframe" } }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`${signIn}&prompt=none`);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("reloads the document for a data request, to sign in from the page", async () => {
    const data = `${shellUrl}/worker/jobs.data?q=plumb`;
    for (const [url, init] of [
      [data, { headers: { "Sec-Fetch-Dest": "empty" } }],
      [data, { method: "POST", headers: { "Sec-Fetch-Dest": "empty" } }],
      [page, { method: "POST", headers: { "Sec-Fetch-Dest": "document" } }],
    ] as const) {
      const { next, response } = await runMiddleware(
        configured,
        new Request(url, init),
      );

      expect(next).not.toHaveBeenCalled();
      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(signIn);
      expect(response.headers.get("X-Remix-Reload-Document")).toBe("true");
    }
  });

  it("lets /auth/* through", async () => {
    const { next, response } = await runMiddleware(
      configured,
      new Request(`${shellUrl}/auth/callback?code=x`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("page");
  });
});

const alice = { sub: "auth0|alice", name: "Alice", email: "alice@example.com" };

/** Name → value, from a response's `Set-Cookie` headers. */
function setCookies(response: Response) {
  return new Map(
    response.headers.getSetCookie().map((header) => {
      const [pair] = header.split(";");
      const at = pair.indexOf("=");
      return [pair.slice(0, at), { header, value: pair.slice(at + 1) }];
    }),
  );
}

function cookieHeader(cookies: Map<string, { value: string }>) {
  return [...cookies].map(([name, { value }]) => `${name}=${value}`).join("; ");
}

async function setUp(options: Partial<AuthOptions> = {}) {
  const auth0 = await fakeAuth0("auth.example");
  const settings = {
    ...configured,
    customFetch: auth0.customFetch,
    ...options,
  };
  const url = settings.url!;
  const auth = createAuth(settings);

  /** `GET /auth/login`, coming back to `returnTo`. */
  async function startSignIn(returnTo: string) {
    return auth.handler(
      new Request(`${url}/auth/login?returnTo=${encodeURIComponent(returnTo)}`),
    );
  }

  /** Signs in through Auth0 as `user`, returning the callback's response. */
  async function signIn(returnTo: string, user = alice, sid = "sid-1") {
    const login = await startSignIn(returnTo);
    const callback = auth0.authorize(login.headers.get("Location")!, user, sid);
    return auth.handler(
      new Request(callback, {
        headers: { Cookie: cookieHeader(setCookies(login)) },
      }),
    );
  }

  return { auth, auth0, settings, startSignIn, signIn };
}

describe("signing in", () => {
  it("starts at Auth0, as this package's client, for the User's name and email only", async () => {
    const { startSignIn } = await setUp();

    const response = await startSignIn(`${shellUrl}/worker`);

    expect(response.status).toBe(302);
    const authorize = new URL(response.headers.get("Location")!);
    expect(authorize.origin).toBe("https://auth.example");
    expect(authorize.searchParams.get("client_id")).toBe("shell-client");
    expect(authorize.searchParams.get("scope")).toBe("openid profile email");
    expect(authorize.searchParams.get("redirect_uri")).toBe(
      `${shellUrl}/auth/callback`,
    );
  });

  it("signs in silently at Auth0 when asked to, and interactively otherwise", async () => {
    const { auth, startSignIn } = await setUp();

    const silent = await auth.handler(
      new Request(`${shellUrl}/auth/login?returnTo=%2Fworker&prompt=none`),
    );
    const interactive = await startSignIn(`${shellUrl}/worker`);

    const prompt = (response: Response) =>
      new URL(response.headers.get("Location")!).searchParams.get("prompt");
    expect(prompt(silent)).toBe("none");
    expect(prompt(interactive)).toBeNull();
  });

  it("comes back to the page it was asked for, signed in", async () => {
    const { signIn } = await setUp();
    const page = `${shellUrl}/worker/jobs?q=plumb#notes`;

    const callback = await signIn(page);

    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(page);

    const context = new RouterContextProvider();
    const { next, response } = await runMiddleware(
      configured,
      new Request(page, {
        headers: {
          "Sec-Fetch-Dest": "document",
          Cookie: cookieHeader(setCookies(callback)),
        },
      }),
      context,
    );
    expect(next).toHaveBeenCalled();
    expect(await response.text()).toBe("page");
    expect(getUser(context)).toEqual({
      id: alice.sub,
      name: alice.name,
      email: alice.email,
    });
  });

  it("comes back to its own origin or an allowed one, and otherwise to /", async () => {
    const { signIn } = await setUp();

    for (const [returnTo, expected] of [
      ["/worker?x=1", `${shellUrl}/worker?x=1`],
      ["https://worker.example/jobs#top", "https://worker.example/jobs#top"],
      ["https://evil.example/jobs", `${shellUrl}/`],
      ["//evil.example/jobs", `${shellUrl}/`],
      ["javascript:alert(1)", `${shellUrl}/`],
      ["", `${shellUrl}/`],
    ]) {
      const callback = await signIn(returnTo);
      expect(callback.headers.get("Location"), returnTo).toBe(expected);
    }
  });

  it("names its cookies after the package, and keeps the Session for an hour", async () => {
    const { startSignIn, signIn } = await setUp();

    expect([...setCookies(await startSignIn("/")).keys()]).toEqual([
      "poc_shell_tx",
    ]);

    const session = [...setCookies(await signIn("/"))].filter(([name]) =>
      name.startsWith("poc_shell_session"),
    );
    expect(session).not.toHaveLength(0);
    for (const [, { header }] of session) {
      expect(header).toMatch(/Max-Age=3600(;|$)/);
      expect(header).toMatch(/HttpOnly/);
      expect(header).toMatch(/Secure/);
    }
  });

  it("makes the Session cookie Secure only on https", async () => {
    const { signIn } = await setUp({ url: "http://localhost:5173" });

    const callback = await signIn("/");

    const session = [...setCookies(callback)].filter(([name]) =>
      name.startsWith("poc_shell_session"),
    );
    expect(session).not.toHaveLength(0);
    for (const [, { header }] of session) {
      expect(header).not.toMatch(/Secure/);
    }
  });

  it("never slides the Session: an hour after signing in, it's over", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { signIn } = await setUp();
      const callback = await signIn("/");
      const cookie = cookieHeader(setCookies(callback));

      async function load() {
        const { next } = await runMiddleware(
          configured,
          new Request(`${shellUrl}/worker`, {
            headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
          }),
        );
        return next.mock.calls.length > 0;
      }

      vi.advanceTimersByTime(59 * 60 * 1000);
      expect(await load()).toBe(true);
      vi.advanceTimersByTime(2 * 60 * 1000);
      expect(await load()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows an error page when Auth0 won't sign in", async () => {
    const { auth, startSignIn } = await setUp();
    const login = await startSignIn("/");

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/callback?code=not-a-code`, {
        headers: { Cookie: cookieHeader(setCookies(login)) },
      }),
    );

    expect(response.status).toBe(500);
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(await response.text()).toMatch(/couldn't sign you in/i);
    expect(setCookies(response).has("poc_shell_session.0")).toBe(false);
  });
});

describe("an ended Session", () => {
  it("is cleared and treated as signed out", async () => {
    const record = inMemoryRecord();
    const { signIn } = await setUp({ record });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));
    await record.end("sid-7");

    const { next, response } = await runMiddleware(
      { ...configured, record },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "iframe", Cookie: cookie },
      }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(/^\/auth\/login\?/);
    const cleared = setCookies(response).get("poc_shell_session.0");
    expect(cleared?.header).toMatch(/Max-Age=0/);
  });

  it("leaves other Sessions signed in", async () => {
    const record = inMemoryRecord();
    const { signIn } = await setUp({ record });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));
    await record.end("sid-8");

    const { next } = await runMiddleware(
      { ...configured, record },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
      }),
    );

    expect(next).toHaveBeenCalled();
  });

  it("fails closed when the record can't be read", async () => {
    const { signIn } = await setUp();
    const cookie = cookieHeader(setCookies(await signIn("/")));
    const failing: SignOutRecord = {
      hasEnded: () => Promise.reject(new Error("table unreachable")),
      end: () => Promise.reject(new Error("table unreachable")),
    };

    const { next, response } = await runMiddleware(
      { ...configured, record: failing },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
      }),
    );

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBeGreaterThanOrEqual(500);
  });
});

describe("signing out", () => {
  it("records the Session as ended, clears the cookie, and signs out at Auth0", async () => {
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({ record, ownsSignOut: true });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie },
      }),
    );

    expect(record.ended).toEqual(new Set(["sid-7"]));
    expect(response.status).toBe(302);
    const logout = new URL(response.headers.get("Location")!);
    expect(logout.origin + logout.pathname).toBe(
      "https://auth.example/oidc/logout",
    );
    expect(logout.searchParams.get("client_id")).toBe("shell-client");
    expect(logout.searchParams.get("post_logout_redirect_uri")).toBe(
      `${shellUrl}/`,
    );
    expect(setCookies(response).get("poc_shell_session.0")?.header).toMatch(
      /Max-Age=0/,
    );
  });

  it("doesn't leave for Auth0 until the record is written", async () => {
    const { auth, signIn } = await setUp({
      ownsSignOut: true,
      record: {
        hasEnded: async () => false,
        end: () => Promise.reject(new Error("table unreachable")),
      },
    });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie },
      }),
    );

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(response.headers.get("Location")).toBeNull();
    expect(setCookies(response).has("poc_shell_session.0")).toBe(false);
  });

  it("signs out at Auth0 even without a Session", async () => {
    const record = inMemoryRecord();
    const { auth } = await setUp({ record, ownsSignOut: true });

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, { method: "POST" }),
    );

    expect(record.ended.size).toBe(0);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(
      /^https:\/\/auth\.example\/oidc\/logout\?/,
    );
  });

  it("is only the Shell's: an App has no /auth/logout", async () => {
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({ record });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie },
      }),
    );

    expect(response.status).toBe(404);
    expect(record.ended.size).toBe(0);
  });
});

describe("without the links", () => {
  const unconfigured = [
    { ...configured, auth0: undefined },
    { ...configured, client: undefined },
    { ...configured, url: undefined },
    { ...configured, signOutRecord: undefined, record: undefined },
  ];

  it("refuses every page, saying sign-in isn't configured", async () => {
    for (const options of unconfigured) {
      const { next, response } = await runMiddleware(
        options,
        new Request(`${shellUrl}/worker`, {
          headers: { "Sec-Fetch-Dest": "document" },
        }),
      );

      expect(next).not.toHaveBeenCalled();
      expect(response.status).toBe(500);
      expect(await response.text()).toMatch(/sign-in isn't configured/i);
    }
  });

  it("refuses sign-in too", async () => {
    for (const options of unconfigured) {
      const response = await createAuth(options).handler(
        new Request(`${shellUrl}/auth/login?returnTo=/`),
      );

      expect(response.status).toBe(500);
      expect(await response.text()).toMatch(/sign-in isn't configured/i);
    }
  });
});
