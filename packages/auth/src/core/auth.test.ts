import {
  CookieTransactionStore,
  StatelessStateStore,
} from "@auth0/auth0-server-js";
import { describe, expect, it, vi } from "vitest";

import {
  appAuthOptions,
  type AuthOptions,
  createAuthClient,
  credentialOptions,
  handleAuth,
  impersonatable,
  impersonationOptions,
  requireSignIn,
  shellAuthOptions,
} from "./auth";
import { type CookieJar, cookieHandler } from "./cookies";
import { type FakeUser, fakeAuth0 } from "./fake-auth0";
import type {
  ImpersonationRecord,
  TenantUser,
  UserLookup,
} from "./impersonation";
import { signInAgainUrl } from "./sign-in-again";
import type { SignOutRecord } from "./sign-out-record";
import type { User } from "./user";

const shellUrl = "https://shell.example";

const configured: AuthOptions = {
  name: "shell",
  role: { kind: "shell" },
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

/** The `Origin`s the Shell must refuse, `null` for none, by whose they are. */
const foreignOrigins: [string, string | null][] = [
  ["another site's", "https://evil.example"],
  ["a sibling subdomain's", "https://worker.shell.example"],
  ["an App's", "https://worker.example"],
  ["a null", "null"],
  ["no", null],
];

/** One package's sign-in, from its options: its handler and sign-out. */
function authFor(options: AuthOptions) {
  const client = createAuthClient(options);
  return {
    handler: (request: Request) => handleAuth(client, request),
    signOutUrl: client?.signOutUrl,
  };
}

/**
 * Requires sign-in for a request, as an adapter would: for the page the
 * request is for (a data request's URL without its `.data` suffix), with a
 * reload that says where it reloads. Says whether the request was let
 * through, with its User, and what was answered: "page" when let through.
 */
async function requireSignInFor(options: AuthOptions, request: Request) {
  const page = new URL(request.url);
  page.pathname = page.pathname.replace(/\.data$/, "");
  const result = await requireSignIn(createAuthClient(options), request, {
    page,
    reloadDocument: (at) =>
      new Response(null, {
        status: 401,
        headers: { "X-Reload": at.pathname + at.search },
      }),
  });
  return {
    passed: result.kind !== "respond",
    user: result.kind === "signed-in" ? result.user : undefined,
    impersonation:
      result.kind === "signed-in" ? result.impersonation : undefined,
    signedInAt: result.kind === "signed-in" ? result.signedInAt : undefined,
    response:
      result.kind === "respond" ? result.response : new Response("page"),
  };
}

describe("the sign-in requirement, signed out", () => {
  const page = `${shellUrl}/worker/jobs?q=plumb`;
  const signIn = `/auth/login?returnTo=${encodeURIComponent(page)}`;

  it("sends a top-level page load to sign in, coming back to the page", async () => {
    const { passed, response } = await requireSignInFor(
      configured,
      new Request(page, { headers: { "Sec-Fetch-Dest": "document" } }),
    );

    expect(passed).toBe(false);
    // A page, not a 302, so the browser can add the fragment, which the
    // server never sees.
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("location.hash");
    expect(html).toContain(`url=${signIn.replaceAll("&", "&amp;")}`);
  });

  it("sends a framed page load to sign in silently, coming back to the page", async () => {
    const { passed, response } = await requireSignInFor(
      configured,
      new Request(page, { headers: { "Sec-Fetch-Dest": "iframe" } }),
    );

    expect(passed).toBe(false);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(`${signIn}&prompt=none`);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  // Reloaded, the page then signs in as a page load does: at the top level,
  // or silently in a frame, where Auth0's own page can't be shown.
  it("reloads the document at the page for a data request or a form", async () => {
    const data = `${shellUrl}/worker/jobs.data?q=plumb`;
    for (const [url, init] of [
      [data, { headers: { "Sec-Fetch-Dest": "empty" } }],
      [data, { method: "POST", headers: { "Sec-Fetch-Dest": "empty" } }],
      [page, { method: "POST", headers: { "Sec-Fetch-Dest": "document" } }],
    ] as const) {
      const { passed, response } = await requireSignInFor(
        configured,
        new Request(url, init),
      );

      expect(passed).toBe(false);
      expect(response.status).toBe(401);
      expect(response.headers.get("X-Reload")).toBe("/worker/jobs?q=plumb");
    }
  });

  it("lets /auth/* through, with no User", async () => {
    const { passed, user } = await requireSignInFor(
      configured,
      new Request(`${shellUrl}/auth/callback?code=x`, {
        headers: { "Sec-Fetch-Dest": "document" },
      }),
    );

    expect(passed).toBe(true);
    expect(user).toBeUndefined();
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

/**
 * Only the cookies a browser like Firefox sends on a cross-site redirect into
 * a frame, such as Auth0's in dev back to a framed callback: `SameSite=None`.
 */
function crossSite(cookies: Map<string, { header: string; value: string }>) {
  return new Map(
    [...cookies].filter(([, { header }]) => /SameSite=None/.test(header)),
  );
}

function cookieHeader(cookies: Map<string, { value: string }>) {
  return [...cookies].map(([name, { value }]) => `${name}=${value}`).join("; ");
}

/**
 * The transaction cookie a sign-in started with `login` sets, and its
 * framed copy: each sign-in's own, named for the `state` it sends to Auth0.
 */
function transactionCookies(name: string, login: Response) {
  const state = new URL(login.headers.get("Location")!).searchParams.get(
    "state",
  );
  expect(state).toMatch(/^[A-Za-z0-9_-]{22}$/);
  return [`poc_${name}_tx_${state}`, `poc_${name}_tx_${state}_framed`];
}

/**
 * A package's Session cookie for Alice with no `sid` (the Shell's unless
 * told otherwise), which Auth0 never issues (the callback refuses one) but a
 * cookie could still hold.
 */
async function sessionWithoutSid({
  name,
  client,
}: Pick<AuthOptions, "name" | "client"> = configured) {
  const jar: CookieJar = { cookies: {}, setCookies: [] };
  const store = new StatelessStateStore<CookieJar>(
    {
      secret: client!.cookieSecret,
      rolling: false,
      absoluteDuration: 3600,
    },
    cookieHandler,
  );
  await store.set(
    `poc_${name}_session`,
    {
      user: alice,
      idToken: undefined,
      refreshToken: undefined,
      tokenSets: [],
      internal: { sid: "", createdAt: Math.floor(Date.now() / 1000) },
    },
    false,
    jar,
  );
  return jar.setCookies.map((header) => header.split(";")[0]).join("; ");
}

async function setUp(options: Partial<AuthOptions> = {}, { padding = 0 } = {}) {
  const auth0 = await fakeAuth0("auth.example", { padding });
  const settings = {
    ...configured,
    customFetch: auth0.customFetch,
    ...options,
  };
  const url = settings.url!;
  const auth = authFor(settings);

  /** `GET /auth/login`, coming back to `returnTo`, silently if asked. */
  async function startSignIn(returnTo: string, { silent = false } = {}) {
    const prompt = silent ? "&prompt=none" : "";
    return auth.handler(
      new Request(
        `${url}/auth/login?returnTo=${encodeURIComponent(returnTo)}${prompt}`,
      ),
    );
  }

  /** Signs in through Auth0 as `user`, returning the callback's response. */
  async function signIn(
    returnTo: string,
    user = alice,
    sid: string | null = "sid-1",
    { silent = false } = {},
  ) {
    const login = await startSignIn(returnTo, { silent });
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

  // A frame's silent sign-in can start while the window's own top-level
  // sign-in is on its way to Auth0: each keeps its own transaction.
  it("finishes a sign-in though another started in the same browser since", async () => {
    const { auth, auth0, startSignIn } = await setUp();

    const top = await startSignIn(`${shellUrl}/top`);
    const framed = await startSignIn(`${shellUrl}/framed`, { silent: true });
    const browser = new Map([...setCookies(top), ...setCookies(framed)]);
    const callback = await auth.handler(
      new Request(auth0.authorize(top.headers.get("Location")!, alice), {
        headers: { Cookie: cookieHeader(browser) },
      }),
    );

    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(`${shellUrl}/top`);
  });

  // Started one deploy behind (ADR 0012), with the one transaction cookie
  // every sign-in shared, and no `state`.
  it("finishes a sign-in started before each had its own transaction", async () => {
    const { auth, auth0, startSignIn } = await setUp();
    const jar: CookieJar = { cookies: {}, setCookies: [] };
    await new CookieTransactionStore(
      { secret: configured.client!.cookieSecret },
      cookieHandler,
    ).set(
      "poc_shell_tx",
      { codeVerifier: "verifier", appState: { returnTo: `${shellUrl}/old` } },
      false,
      jar,
    );
    const authorize = new URL(
      (await startSignIn(`${shellUrl}/new`)).headers.get("Location")!,
    );
    authorize.searchParams.delete("state");

    const callback = await auth.handler(
      new Request(auth0.authorize(authorize.href, alice), {
        headers: {
          Cookie: jar.setCookies.map((c) => c.split(";")[0]).join("; "),
        },
      }),
    );

    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(`${shellUrl}/old`);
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

  // Before a change to the User's own sign-in, such as their email (ADR
  // 0031): Auth0 asks for the password again, however recent its Session.
  it("asks Auth0 to sign the User in again, whatever their Session, when asked to", async () => {
    const { auth } = await setUp();

    const again = await auth.handler(
      new Request(new URL(signInAgainUrl(`${shellUrl}/worker`), shellUrl)),
    );

    const authorize = new URL(again.headers.get("Location")!);
    expect(authorize.searchParams.get("prompt")).toBe("login");
    expect(authorize.searchParams.get("max_age")).toBe("0");
  });

  it("comes back to the page it was asked for after signing in again", async () => {
    const { auth, auth0 } = await setUp();
    const login = await auth.handler(
      new Request(
        new URL(signInAgainUrl(`${shellUrl}/settings/info`), shellUrl),
      ),
    );

    const callback = await auth.handler(
      new Request(auth0.authorize(login.headers.get("Location")!, alice), {
        headers: { Cookie: cookieHeader(setCookies(login)) },
      }),
    );

    expect(callback.headers.get("Location")).toBe(`${shellUrl}/settings/info`);
  });

  it("never signs in again silently: asked for both, it asks for the password", async () => {
    const { auth } = await setUp();

    const again = await auth.handler(
      new Request(
        `${shellUrl}/auth/login?returnTo=%2Fworker&prompt=none&reauthenticate=1`,
      ),
    );

    const authorize = new URL(again.headers.get("Location")!);
    expect(authorize.searchParams.get("prompt")).toBe("login");
  });

  it("comes back to the page it was asked for, signed in", async () => {
    const { signIn } = await setUp();
    const page = `${shellUrl}/worker/jobs?q=plumb#notes`;

    const callback = await signIn(page);

    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(page);

    const { passed, user } = await requireSignInFor(
      configured,
      new Request(page, {
        headers: {
          "Sec-Fetch-Dest": "document",
          Cookie: cookieHeader(setCookies(callback)),
        },
      }),
    );
    expect(passed).toBe(true);
    expect(user).toEqual({
      id: alice.sub,
      name: alice.name,
      email: alice.email,
    });
  });

  /** When the package reads the User last signed in, from a sign-in's Session. */
  async function signedInAtAfterSigningIn(user: FakeUser) {
    const { signIn } = await setUp();
    const callback = await signIn(`${shellUrl}/`, user);
    const { passed, signedInAt } = await requireSignInFor(
      configured,
      new Request(`${shellUrl}/`, {
        headers: {
          "Sec-Fetch-Dest": "document",
          Cookie: cookieHeader(setCookies(callback)),
        },
      }),
    );
    expect(passed).toBe(true);
    return signedInAt;
  }

  it("knows when the User last signed in at Auth0, from the ID token's auth_time", async () => {
    expect(
      await signedInAtAfterSigningIn({ ...alice, authTime: 1_796_724_000 }),
    ).toEqual(new Date(1_796_724_000_000));
  });

  it("doesn't know when the User signed in when the ID token has no auth_time", async () => {
    expect(await signedInAtAfterSigningIn(alice)).toBeUndefined();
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

    const login = await startSignIn("/");
    const started = setCookies(login);
    const [transaction, framed] = transactionCookies("shell", login);
    expect([...started.keys()]).toEqual([transaction, framed]);
    // The framed callback's copy, for a browser that withholds the original
    // on a cross-site redirect into a frame.
    expect(started.get(transaction)?.header).toMatch(/SameSite=Lax/);
    expect(started.get(framed)?.header).toMatch(/Secure; SameSite=None/);
    expect(started.get(framed)?.value).toBe(started.get(transaction)?.value);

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

  it("keeps only the User and the sid in an App's Session, however bulky Auth0's tokens", async () => {
    // Auth0's tokens took a qa Session to four cookies, past what the CDN
    // in front of each package lets through.
    const { signIn } = await setUp(worker, { padding: 4000 });

    const session = [...setCookies(await signIn("/"))].filter(([name]) =>
      name.startsWith("poc_worker_session"),
    );
    expect(session.map(([name]) => name)).toEqual(["poc_worker_session.0"]);

    const store = new StatelessStateStore<CookieJar>(
      {
        secret: worker.client!.cookieSecret,
        rolling: false,
        absoluteDuration: 3600,
      },
      cookieHandler,
    );
    const state = await store.get("poc_worker_session", {
      cookies: Object.fromEntries(
        session.map(([name, { value }]) => [name, value]),
      ),
      setCookies: [],
    });
    expect(state).toEqual({
      user: { ...alice, sid: "sid-1" },
      tokenSets: [],
      internal: { sid: "sid-1", createdAt: expect.any(Number) },
      exp: expect.any(Number),
    });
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
        const { passed } = await requireSignInFor(
          configured,
          new Request(`${shellUrl}/worker`, {
            headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
          }),
        );
        return passed;
      }

      vi.advanceTimersByTime(59 * 60 * 1000);
      expect(await load()).toBe(true);
      vi.advanceTimersByTime(2 * 60 * 1000);
      expect(await load()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  // The middleware would clear it and sign in again, round and round.
  it("refuses a Session without a sid, setting no cookie", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { signIn } = await setUp();

    const callback = await signIn("/", alice, null);

    expect(callback.status).toBe(500);
    expect(await callback.text()).toMatch(/couldn't sign you in/i);
    expect(setCookies(callback).has("poc_shell_session.0")).toBe(false);
    expect(error).toHaveBeenCalledWith(
      "Sign-in failed",
      new Error("Auth0's ID token has no sid"),
    );
  });

  it("shows an error page when Auth0 won't sign in", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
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
    expect(error).toHaveBeenCalledWith(
      "Sign-in failed",
      expect.objectContaining({ name: "MissingTransactionError" }),
    );
  });
});

const workerUrl = "https://worker.example";

/** An App's options: the Worker, framed by the Shell. */
const worker: Partial<AuthOptions> = {
  name: "worker",
  role: { kind: "app", shellUrl },
  url: workerUrl,
  returnToOrigins: [shellUrl],
  client: {
    clientId: "worker-client",
    clientSecret: "worker-secret",
    cookieSecret: "another-cookie-secret-that-is-long-enough",
  },
};

/**
 * Runs a page's inline scripts the way a browser would, in a window that's
 * framed (by default) or the top window. Returns what they did.
 */
function runPage(html: string, { framed = true, hash = "" } = {}) {
  const posted: { message: unknown; targetOrigin: string }[] = [];
  const navigated: string[] = [];
  const listeners: ((event: Partial<MessageEvent>) => void)[] = [];
  const window: Record<string, unknown> = {
    location: { hash, replace: (url: string) => navigated.push(url) },
    addEventListener: (type: string, listener: (typeof listeners)[number]) => {
      if (type === "message") listeners.push(listener);
    },
  };
  window.parent = framed
    ? {
        postMessage: (message: unknown, targetOrigin: string) =>
          posted.push({ message, targetOrigin }),
      }
    : window;
  for (const [, script] of html.matchAll(/<script>(.*?)<\/script>/gs)) {
    new Function("window", script)(window);
  }
  /** A message to the page, from its parent unless `source` says otherwise. */
  function receive(event: Partial<MessageEvent>) {
    for (const listener of listeners) {
      listener({ source: window.parent as MessageEventSource, ...event });
    }
  }
  return { posted, navigated, receive };
}

describe("a silent sign-in Auth0 refuses", () => {
  const page = `${workerUrl}/jobs/42?x=1`;

  async function setUpWorker(options: Partial<AuthOptions> = {}) {
    const { auth, auth0 } = await setUp({ ...worker, ...options });
    const url = options.url ?? workerUrl;

    /**
     * A framed silent sign-in for `returnTo` that Auth0 answers with `error`,
     * its callback carrying only `SameSite=None` cookies when `crossSite`.
     */
    async function refused(
      returnTo: string,
      error: string,
      cookie = "",
      { crossSite: fromCrossSite = false } = {},
    ) {
      const login = await auth.handler(
        new Request(
          `${url}/auth/login?returnTo=${encodeURIComponent(returnTo)}&prompt=none`,
        ),
      );
      const callback = auth0.refuse(login.headers.get("Location")!, error);
      const started = setCookies(login);
      return auth.handler(
        new Request(callback, {
          headers: {
            "Sec-Fetch-Dest": "iframe",
            Cookie: [
              cookieHeader(fromCrossSite ? crossSite(started) : started),
              cookie,
            ]
              .filter(Boolean)
              .join("; "),
          },
        }),
      );
    }

    return { auth, auth0, refused };
  }

  it("asks the parent to sign the App in, back to where it was going", async () => {
    const { refused } = await setUpWorker();

    for (const error of [
      "login_required",
      "consent_required",
      "interaction_required",
    ]) {
      const response = await refused(page, error);

      expect(response.status, error).toBe(200);
      expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(runPage(await response.text()).posted, error).toEqual([
        {
          message: {
            type: "poc:sign-in-required",
            client: "app",
            path: "/jobs/42",
            search: "?x=1",
          },
          targetOrigin: shellUrl,
        },
      ]);
    }
  });

  it("asks again when the parent says it has started listening", async () => {
    const { refused } = await setUpWorker();
    const run = runPage(await (await refused(page, "login_required")).text());

    run.receive({
      origin: "https://evil.example",
      data: { type: "poc:report-location" },
    });
    run.receive({ origin: shellUrl, data: { type: "other" } });
    run.receive({
      origin: shellUrl,
      source: null,
      data: { type: "poc:report-location" },
    });
    expect(run.posted).toHaveLength(1);

    run.receive({ origin: shellUrl, data: { type: "poc:report-location" } });
    expect(run.posted).toHaveLength(2);
    expect(run.posted[1]).toEqual(run.posted[0]);
  });

  it("asks the parent even when the browser withholds SameSite=Lax cookies from the callback, as Firefox does after a cross-site Auth0", async () => {
    const { refused } = await setUpWorker();

    const response = await refused(page, "login_required", "", {
      crossSite: true,
    });

    expect(response.status).toBe(200);
    expect(runPage(await response.text()).posted).toHaveLength(1);
  });

  it("signs in no one, and drops the sign-in it started", async () => {
    const { refused } = await setUpWorker();

    const cookies = setCookies(await refused(page, "login_required"));

    const [transaction, framed] = [...cookies.keys()];
    expect(transaction).toMatch(/^poc_worker_tx_[A-Za-z0-9_-]{22}$/);
    expect(framed).toBe(`${transaction}_framed`);
    for (const { header } of cookies.values()) {
      expect(header).toMatch(/Max-Age=0/);
    }
  });

  it("asks the Bridge to sign a Bridged Shell in as the Shell", async () => {
    const { auth, auth0 } = await setUp();
    const bridgedShell = `${shellUrl}/worker/jobs/42?_shell=bridge`;
    const login = await auth.handler(
      new Request(
        `${shellUrl}/auth/login?returnTo=${encodeURIComponent(bridgedShell)}&prompt=none`,
      ),
    );
    const response = await auth.handler(
      new Request(
        auth0.refuse(login.headers.get("Location")!, "login_required"),
        {
          headers: { Cookie: cookieHeader(setCookies(login)) },
        },
      ),
    );

    // The Bridge is on an App's origin: any the Shell may return to.
    expect(runPage(await response.text()).posted).toEqual([
      {
        message: {
          type: "poc:sign-in-required",
          client: "shell",
          path: "/worker/jobs/42",
          search: "?_shell=bridge",
        },
        targetOrigin: "https://worker.example",
      },
    ]);
  });

  it("signs in at the top level itself when nothing frames it", async () => {
    const { refused } = await setUpWorker();

    const response = await refused(page, "login_required");

    const { posted, navigated } = runPage(await response.text(), {
      framed: false,
    });
    expect(posted).toEqual([]);
    expect(navigated).toEqual([
      `/auth/login?returnTo=${encodeURIComponent(page)}`,
    ]);
  });

  describe("moments after a top-level sign-in", () => {
    const shellPage = `${shellUrl}/worker/jobs/42?x=1`;

    /**
     * The App signs in at the top level, as the Shell sends it to. With
     * `crossSite`, only the cookies a framed callback gets after a cross-site
     * redirect.
     */
    async function signInAtTopLevel(
      auth0: Awaited<ReturnType<typeof fakeAuth0>>,
      auth: ReturnType<typeof authFor>,
      { crossSite: fromCrossSite = false } = {},
    ) {
      const login = await auth.handler(
        new Request(
          `${workerUrl}/auth/login?returnTo=${encodeURIComponent(shellPage)}`,
        ),
      );
      const callback = await auth.handler(
        new Request(auth0.authorize(login.headers.get("Location")!, alice), {
          headers: { Cookie: cookieHeader(setCookies(login)) },
        }),
      );
      // Only what isn't the Session: the frame comes back without it.
      const cookies = setCookies(callback);
      for (const name of cookies.keys()) {
        if (name.startsWith("poc_worker_session")) cookies.delete(name);
      }
      return cookieHeader(fromCrossSite ? crossSite(cookies) : cookies);
    }

    it("offers a Sign in button for that same top-level sign-in, instead of asking again", async () => {
      const { auth, auth0, refused } = await setUpWorker();
      const cookie = await signInAtTopLevel(auth0, auth);

      const response = await refused(page, "consent_required", cookie);

      const html = await response.text();
      expect(runPage(html).posted).toEqual([]);
      const form = /<form ([^>]*)>(.*?)<\/form>/s.exec(html);
      expect(form?.[1]).toContain('method="get"');
      expect(form?.[1]).toContain('action="/auth/login"');
      expect(form?.[1]).toContain('target="_top"');
      expect(form?.[2]).toContain(
        `name="returnTo" value="${shellPage.replaceAll("&", "&amp;")}"`,
      );
      expect(form?.[2]).toMatch(/<button[^>]*>Sign in<\/button>/);
    });

    it("offers the Sign in button even when the browser withholds SameSite=Lax cookies from the callback", async () => {
      const { auth, auth0, refused } = await setUpWorker();
      const cookie = await signInAtTopLevel(auth0, auth, { crossSite: true });

      const response = await refused(page, "consent_required", cookie, {
        crossSite: true,
      });

      const html = await response.text();
      expect(runPage(html).posted).toEqual([]);
      expect(html).toMatch(/<button[^>]*>Sign in<\/button>/);
    });

    it("asks the parent again once a minute has passed", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const { auth, auth0, refused } = await setUpWorker();
        const cookie = await signInAtTopLevel(auth0, auth);
        vi.advanceTimersByTime(61 * 1000);

        const response = await refused(page, "consent_required", cookie);

        expect(runPage(await response.text()).posted).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("a silent sign-in that works", () => {
    async function signInSilently(returnTo: string) {
      const { auth, auth0 } = await setUpWorker();
      const login = await auth.handler(
        new Request(
          `${workerUrl}/auth/login?returnTo=${encodeURIComponent(returnTo)}&prompt=none`,
        ),
      );
      return auth.handler(
        new Request(auth0.authorize(login.headers.get("Location")!, alice), {
          headers: {
            "Sec-Fetch-Dest": "iframe",
            Cookie: cookieHeader(setCookies(login)),
          },
        }),
      );
    }

    it("goes on from a page of its own, not a redirect, so a browser that withholds SameSite=Lax cookies after a cross-site redirect still sends the new Session's", async () => {
      const callback = await signInSilently(page);

      expect(callback.status).toBe(200);
      expect(callback.headers.get("Location")).toBeNull();
      expect(callback.headers.get("Content-Type")).toMatch(/^text\/html/);
      expect(callback.headers.get("Cache-Control")).toBe("no-store");
      expect(
        [...setCookies(callback).keys()].some((name) =>
          name.startsWith("poc_worker_session"),
        ),
      ).toBe(true);
      expect(runPage(await callback.text()).navigated).toEqual([page]);
    });

    it("keeps the fragment the browser carried to the callback", async () => {
      const callback = await signInSilently(page);

      expect(
        runPage(await callback.text(), { hash: "#top" }).navigated,
      ).toEqual([`${page}#top`]);
    });

    it("keeps a fragment its returnTo has of its own", async () => {
      const callback = await signInSilently(`${page}#jobs`);

      expect(
        runPage(await callback.text(), { hash: "#top" }).navigated,
      ).toEqual([`${page}#jobs`]);
    });
  });

  it("isn't guarded after a silent sign-in that worked", async () => {
    const { auth, auth0, refused } = await setUpWorker();
    const login = await auth.handler(
      new Request(
        `${workerUrl}/auth/login?returnTo=${encodeURIComponent(page)}&prompt=none`,
      ),
    );
    const callback = await auth.handler(
      new Request(auth0.authorize(login.headers.get("Location")!, alice), {
        headers: { Cookie: cookieHeader(setCookies(login)) },
      }),
    );
    const cookies = setCookies(callback);
    for (const name of cookies.keys()) {
      if (name.startsWith("poc_worker_session")) cookies.delete(name);
    }

    const response = await refused(
      page,
      "consent_required",
      cookieHeader(cookies),
    );

    expect(runPage(await response.text()).posted).toHaveLength(1);
  });

  it("is an error for an interactive sign-in", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { auth, auth0 } = await setUpWorker();
    const login = await auth.handler(
      new Request(
        `${workerUrl}/auth/login?returnTo=${encodeURIComponent(page)}`,
      ),
    );

    const response = await auth.handler(
      new Request(
        auth0.refuse(login.headers.get("Location")!, "login_required"),
        {
          headers: { Cookie: cookieHeader(setCookies(login)) },
        },
      ),
    );

    expect(response.status).toBe(500);
    expect(await response.text()).toMatch(/couldn't sign you in/i);
    expect(error).toHaveBeenCalledWith(
      "Sign-in failed",
      expect.objectContaining({ name: "TokenByCodeError" }),
    );
  });
});

describe("an ended Session", () => {
  it("is cleared and treated as signed out", async () => {
    const record = inMemoryRecord();
    const { signIn } = await setUp({ record });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));
    await record.end("sid-7");

    const { passed, response } = await requireSignInFor(
      { ...configured, record },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "iframe", Cookie: cookie },
      }),
    );

    expect(passed).toBe(false);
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

    const { passed } = await requireSignInFor(
      { ...configured, record },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
      }),
    );

    expect(passed).toBe(true);
  });

  // Without `sid` the record can't say whether the Session was signed out.
  it("includes a Session without a sid, which is cleared and treated as signed out", async () => {
    const record = inMemoryRecord();
    const cookie = await sessionWithoutSid();

    const { passed, response } = await requireSignInFor(
      { ...configured, record },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "iframe", Cookie: cookie },
      }),
    );

    expect(passed).toBe(false);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(/^\/auth\/login\?/);
    const cleared = setCookies(response).get("poc_shell_session.0");
    expect(cleared?.header).toMatch(/Max-Age=0/);
  });

  it("fails closed when the record can't be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { signIn } = await setUp();
    const cookie = cookieHeader(setCookies(await signIn("/")));
    const failing: SignOutRecord = {
      hasEnded: () => Promise.reject(new Error("table unreachable")),
      end: () => Promise.reject(new Error("table unreachable")),
    };

    const { passed, response } = await requireSignInFor(
      { ...configured, record: failing },
      new Request(`${shellUrl}/worker`, {
        headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
      }),
    );

    expect(passed).toBe(false);
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });
});

describe("signing in to an ended Session (an abandoned sign-out)", () => {
  const page = `${shellUrl}/worker/jobs/42?x=1`;

  /** Auth0's sign-out for the Shell's client, back to the Shell's `/`. */
  const shellSignOut = `https://auth.example/oidc/logout?${new URLSearchParams({
    client_id: "shell-client",
    post_logout_redirect_uri: `${shellUrl}/`,
  })}`;

  /** An App, which finishes a sign-out as the Shell's client. */
  const app = worker;

  /** A record where `sid-7`, and only it, was signed out. */
  function endedRecord() {
    const record = inMemoryRecord();
    record.ended.add("sid-7");
    return record;
  }

  function sessionCookies(response: Response) {
    return [...setCookies(response).keys()].filter((name) =>
      name.includes("_session"),
    );
  }

  it("finishes the sign-out at Auth0 at the top level, setting no cookie", async () => {
    const { signIn } = await setUp({ ...app, record: endedRecord() });

    const callback = await signIn(`${workerUrl}/jobs`, alice, "sid-7");

    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(shellSignOut);
    expect(callback.headers.get("Cache-Control")).toBe("no-store");
    expect(sessionCookies(callback)).toEqual([]);
    expect(setCookies(callback).has("poc_worker_top_sign_in")).toBe(false);
  });

  it("finishes the Shell's own sign-out at Auth0 too", async () => {
    const { signIn } = await setUp({ record: endedRecord() });

    const callback = await signIn("/worker", alice, "sid-7");

    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(shellSignOut);
    expect(sessionCookies(callback)).toEqual([]);
  });

  it("asks the parent to finish the sign-out when signing in silently, setting no cookie", async () => {
    const { signIn } = await setUp({ ...app, record: endedRecord() });

    const callback = await signIn(page, alice, "sid-7", { silent: true });

    expect(callback.status).toBe(200);
    expect(callback.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(callback.headers.get("Cache-Control")).toBe("no-store");
    expect(sessionCookies(callback)).toEqual([]);
    expect(runPage(await callback.text()).posted).toEqual([
      { message: { type: "poc:sign-out-required" }, targetOrigin: shellUrl },
    ]);
  });

  it("asks again when the parent says it has started listening", async () => {
    const { signIn } = await setUp({ ...app, record: endedRecord() });
    const callback = await signIn(page, alice, "sid-7", { silent: true });
    const run = runPage(await callback.text());

    run.receive({
      origin: "https://evil.example",
      data: { type: "poc:report-location" },
    });
    run.receive({
      origin: shellUrl,
      source: null,
      data: { type: "poc:report-location" },
    });
    expect(run.posted).toHaveLength(1);

    run.receive({ origin: shellUrl, data: { type: "poc:report-location" } });
    expect(run.posted).toHaveLength(2);
    expect(run.posted[1]).toEqual(run.posted[0]);
  });

  it("asks a Bridged Shell's Bridge, on an App's origin, when the Shell signs in silently", async () => {
    const { signIn } = await setUp({ record: endedRecord() });

    const callback = await signIn(
      `${shellUrl}/worker?_shell=bridge`,
      alice,
      "sid-7",
      { silent: true },
    );

    expect(runPage(await callback.text()).posted).toEqual([
      {
        message: { type: "poc:sign-out-required" },
        targetOrigin: "https://worker.example",
      },
    ]);
  });

  it("finishes the sign-out itself when nothing frames it", async () => {
    const { signIn } = await setUp({ ...app, record: endedRecord() });
    const callback = await signIn(page, alice, "sid-7", { silent: true });

    const { posted, navigated } = runPage(await callback.text(), {
      framed: false,
    });

    expect(posted).toEqual([]);
    expect(navigated).toEqual([shellSignOut]);
  });

  it("signs in as usual when the Session hasn't ended", async () => {
    const { signIn } = await setUp({ ...app, record: endedRecord() });

    const callback = await signIn(page, alice, "sid-8", { silent: true });

    expect(callback.status).toBe(200);
    expect(runPage(await callback.text()).navigated).toEqual([page]);
    expect(sessionCookies(callback)).not.toEqual([]);
  });

  it("tells the Shell and an App's Bridge where to finish it", () => {
    expect(authFor(configured).signOutUrl).toBe(shellSignOut);
    expect(authFor({ ...configured, ...app }).signOutUrl).toBe(shellSignOut);
    expect(
      authFor({ ...configured, auth0: undefined }).signOutUrl,
    ).toBeUndefined();
  });

  it("fails closed when the record can't be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { signIn } = await setUp({
      ...app,
      record: {
        hasEnded: () => Promise.reject(new Error("table unreachable")),
        end: () => Promise.reject(new Error("table unreachable")),
      },
    });

    const callback = await signIn(page);

    expect(callback.status).toBeGreaterThanOrEqual(500);
    expect(callback.headers.get("Location")).toBeNull();
    expect(sessionCookies(callback)).toEqual([]);
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });
});

describe("signing out", () => {
  it("records the Session as ended, clears the cookie, and signs out at Auth0", async () => {
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({ record });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: shellUrl },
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

  it("tells onSessionEnded the sid once the record is written, for the Shell to put Session ended on the Bus", async () => {
    const record = inMemoryRecord();
    const ended: { sid: string; recorded: boolean }[] = [];
    const { auth, signIn } = await setUp({
      record,
      onSessionEnded: async (sid) => {
        ended.push({ sid, recorded: record.ended.has(sid) });
      },
    });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));

    await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: shellUrl },
      }),
    );

    expect(ended).toEqual([{ sid: "sid-7", recorded: true }]);
  });

  it("signs out all the same when onSessionEnded fails, since it's best-effort", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({
      record,
      onSessionEnded: () => Promise.reject(new Error("Bus unreachable")),
    });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: shellUrl },
      }),
    );

    expect(record.ended).toEqual(new Set(["sid-7"]));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(
      /^https:\/\/auth\.example\/oidc\/logout\?/,
    );
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("doesn't tell onSessionEnded of a sign-out it couldn't record", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onSessionEnded = vi.fn(async () => {});
    const { auth, signIn } = await setUp({
      record: {
        hasEnded: async () => false,
        end: () => Promise.reject(new Error("table unreachable")),
      },
      onSessionEnded,
    });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: shellUrl },
      }),
    );

    expect(onSessionEnded).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });

  it("doesn't leave for Auth0 until the record is written", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { auth, signIn } = await setUp({
      record: {
        hasEnded: async () => false,
        end: () => Promise.reject(new Error("table unreachable")),
      },
    });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: shellUrl },
      }),
    );

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(response.headers.get("Location")).toBeNull();
    expect(setCookies(response).has("poc_shell_session.0")).toBe(false);
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });

  it("doesn't leave for Auth0 with a Session it can't record, having no sid", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const record = inMemoryRecord();
    const { auth } = await setUp({ record });
    const cookie = await sessionWithoutSid();

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: shellUrl },
      }),
    );

    expect(record.ended.size).toBe(0);
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(response.headers.get("Location")).toBeNull();
    expect(await response.text()).toMatch(/couldn't sign you out/i);
    expect(error).toHaveBeenCalledWith(
      "Sign-out failed",
      "The Session has no sid",
    );
  });

  it("signs out at Auth0 even without a Session", async () => {
    const record = inMemoryRecord();
    const { auth } = await setUp({ record });

    const response = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Origin: shellUrl },
      }),
    );

    expect(record.ended.size).toBe(0);
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toMatch(
      /^https:\/\/auth\.example\/oidc\/logout\?/,
    );
  });

  it.each(foreignOrigins)(
    "refuses a sign-out with %s Origin, ending no Session and clearing no cookie",
    async (_, origin) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const record = inMemoryRecord();
      const { auth, signIn } = await setUp({ record });
      const cookie = cookieHeader(setCookies(await signIn("/")));

      for (const session of [cookie, ""]) {
        const response = await auth.handler(
          new Request(`${shellUrl}/auth/logout`, {
            method: "POST",
            headers: {
              Cookie: session,
              ...(origin !== null && { Origin: origin }),
            },
          }),
        );

        expect(response.status).toBe(403);
        expect(response.headers.get("Location")).toBeNull();
        expect(response.headers.getSetCookie()).toEqual([]);
      }
      expect(record.ended.size).toBe(0);
      warn.mockRestore();
    },
  );

  it("isn't a plain App's: an App under the Shell has no /auth/logout", async () => {
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({ ...worker, record });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    const response = await auth.handler(
      new Request(`${workerUrl}/auth/logout`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: workerUrl },
      }),
    );

    expect(response.status).toBe(404);
    expect(record.ended.size).toBe(0);
  });
});

/** An App in Isolation (ADR 0006): the Worker, with no Shell. */
const isolatedWorker: Partial<AuthOptions> = {
  ...worker,
  role: { kind: "isolated-app" },
  returnToOrigins: [],
};

/** Auth0's sign-out for the Worker's own client, back to the Worker's `/`. */
const isolatedSignOut = `https://auth.example/oidc/logout?${new URLSearchParams(
  {
    client_id: "worker-client",
    post_logout_redirect_uri: `${workerUrl}/`,
  },
)}`;

describe("an Isolated App", () => {
  function logout(
    auth: ReturnType<typeof authFor>,
    cookie?: string,
    origin = workerUrl,
  ) {
    return auth.handler(
      new Request(`${workerUrl}/auth/logout`, {
        method: "POST",
        headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
      }),
    );
  }

  it("signs in at the top level, even for a framed page load", async () => {
    const page = `${workerUrl}/jobs?q=plumb`;

    const { passed, response } = await requireSignInFor(
      { ...configured, ...isolatedWorker },
      new Request(page, { headers: { "Sec-Fetch-Dest": "iframe" } }),
    );

    expect(passed).toBe(false);
    expect(response.headers.get("Content-Type")).toMatch(/^text\/html/);
    expect(await response.text()).toContain(
      `url=/auth/login?returnTo=${encodeURIComponent(page)}`,
    );
  });

  it("signs in interactively, even when asked to sign in silently", async () => {
    const { auth } = await setUp(isolatedWorker);

    const login = await auth.handler(
      new Request(`${workerUrl}/auth/login?returnTo=%2Fjobs&prompt=none`),
    );

    const authorize = new URL(login.headers.get("Location")!);
    expect(authorize.searchParams.get("client_id")).toBe("worker-client");
    expect(authorize.searchParams.get("prompt")).toBeNull();
  });

  it("comes back only to its own origin, and otherwise to /", async () => {
    const { signIn } = await setUp(isolatedWorker);

    for (const [returnTo, expected] of [
      ["/jobs?x=1", `${workerUrl}/jobs?x=1`],
      [`${workerUrl}/jobs#top`, `${workerUrl}/jobs#top`],
      [`${shellUrl}/worker`, `${workerUrl}/`],
      ["https://evil.example/jobs", `${workerUrl}/`],
    ]) {
      const callback = await signIn(returnTo);
      expect(callback.headers.get("Location"), returnTo).toBe(expected);
    }
  });

  it("finishes an abandoned sign-out at Auth0 as its own client, setting no cookie", async () => {
    const record = inMemoryRecord();
    record.ended.add("sid-7");
    const { auth, signIn } = await setUp({ ...isolatedWorker, record });

    const callback = await signIn(`${workerUrl}/jobs`, alice, "sid-7");

    expect(auth.signOutUrl).toBe(isolatedSignOut);
    expect(callback.status).toBe(302);
    expect(callback.headers.get("Location")).toBe(isolatedSignOut);
    expect(
      [...setCookies(callback).keys()].filter((name) =>
        name.includes("_session"),
      ),
    ).toEqual([]);
  });

  it("signs out itself: records the Session as ended, clears its cookie, and signs out at Auth0 as its own client, back to its `/`", async () => {
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({ ...isolatedWorker, record });
    const cookie = cookieHeader(setCookies(await signIn("/", alice, "sid-7")));

    const response = await logout(auth, cookie);

    expect(record.ended).toEqual(new Set(["sid-7"]));
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(isolatedSignOut);
    expect(setCookies(response).get("poc_worker_session.0")?.header).toMatch(
      /Max-Age=0/,
    );
  });

  it("refuses a sign-out from another origin, the Shell's included, ending no Session", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const record = inMemoryRecord();
    const { auth, signIn } = await setUp({ ...isolatedWorker, record });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    for (const origin of ["https://evil.example", shellUrl]) {
      const response = await logout(auth, cookie, origin);

      expect(response.status, origin).toBe(403);
      expect(response.headers.getSetCookie(), origin).toEqual([]);
    }
    expect(record.ended.size).toBe(0);
    warn.mockRestore();
  });

  it("doesn't leave for Auth0 until the record is written", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { auth, signIn } = await setUp({
      ...isolatedWorker,
      record: {
        hasEnded: async () => false,
        end: () => Promise.reject(new Error("table unreachable")),
      },
    });
    const cookie = cookieHeader(setCookies(await signIn("/")));

    const response = await logout(auth, cookie);

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(response.headers.get("Location")).toBeNull();
    expect(setCookies(response).has("poc_worker_session.0")).toBe(false);
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });

  it("doesn't leave for Auth0 with a Session it can't record, having no sid", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const record = inMemoryRecord();
    const { auth } = await setUp({ ...isolatedWorker, record });

    const response = await logout(
      auth,
      await sessionWithoutSid({ name: "worker", client: worker.client }),
    );

    expect(record.ended.size).toBe(0);
    expect(response.status).toBe(500);
    expect(response.headers.get("Location")).toBeNull();
    expect(error).toHaveBeenCalledWith(
      "Sign-out failed",
      "The Session has no sid",
    );
  });
});

describe("a package's sign-in, from its name and links", () => {
  const record = inMemoryRecord();
  let auth0: Awaited<ReturnType<typeof fakeAuth0>>;

  async function links(client: AuthOptions["client"]) {
    auth0 = await fakeAuth0("auth.example");
    const { customFetch } = auth0;
    const { auth0: tenant, signOutRecord } = configured;
    return { auth0: tenant, client, signOutRecord, customFetch, record };
  }

  /**
   * Signs in through a package's `/auth/*` handler, coming back to
   * `returnTo`. Returns the start and the callback.
   */
  async function signIn(
    handler: ReturnType<typeof authFor>["handler"],
    url: string,
    returnTo: string,
  ) {
    const login = await handler(
      new Request(`${url}/auth/login?returnTo=${encodeURIComponent(returnTo)}`),
    );
    const callback = await handler(
      new Request(auth0.authorize(login.headers.get("Location")!, alice), {
        headers: { Cookie: cookieHeader(setCookies(login)) },
      }),
    );
    return { login, callback };
  }

  it("gives an App its URL from APP_URL, and the Shell's from SHELL_URL", async () => {
    const auth = authFor(
      appAuthOptions(
        "worker",
        { ...(await links(worker.client)), isolated: false },
        { APP_URL: workerUrl, SHELL_URL: shellUrl },
      ),
    );

    const { login, callback } = await signIn(
      auth.handler,
      workerUrl,
      `${shellUrl}/worker`,
    );

    expect([...setCookies(login).keys()]).toEqual(
      transactionCookies("worker", login),
    );
    const authorize = new URL(login.headers.get("Location")!);
    expect(authorize.searchParams.get("redirect_uri")).toBe(
      `${workerUrl}/auth/callback`,
    );
    // The Shell frames it, so may be where it comes back to.
    expect(callback.headers.get("Location")).toBe(`${shellUrl}/worker`);
    expect(
      new URL(auth.signOutUrl!).searchParams.get("post_logout_redirect_uri"),
    ).toBe(`${shellUrl}/`);
    const logout = await auth.handler(
      new Request(`${workerUrl}/auth/logout`, {
        method: "POST",
        headers: { Origin: workerUrl },
      }),
    );
    expect(logout.status).toBe(404);
  });

  it("makes an App in Isolation an Isolated App, signing out itself and coming back only to its own origin", async () => {
    const auth = authFor(
      appAuthOptions(
        "worker",
        { ...(await links(worker.client)), isolated: true },
        { APP_URL: workerUrl, SHELL_URL: shellUrl },
      ),
    );

    const { callback } = await signIn(
      auth.handler,
      workerUrl,
      `${shellUrl}/worker`,
    );

    expect(callback.headers.get("Location")).toBe(`${workerUrl}/`);
    expect(auth.signOutUrl).toBe(isolatedSignOut);
    const logout = await auth.handler(
      new Request(`${workerUrl}/auth/logout`, {
        method: "POST",
        headers: { Origin: workerUrl },
      }),
    );
    expect(logout.status).toBe(302);
    expect(logout.headers.get("Location")).toBe(isolatedSignOut);
  });

  it("gives the Shell its URL from SHELL_URL, and sign-out", async () => {
    const auth = authFor(
      shellAuthOptions(
        { ...(await links(configured.client)), appUrls: [workerUrl] },
        { SHELL_URL: shellUrl },
      ),
    );

    const { login, callback } = await signIn(
      auth.handler,
      shellUrl,
      `${workerUrl}/jobs`,
    );

    expect([...setCookies(login).keys()]).toEqual(
      transactionCookies("shell", login),
    );
    const authorize = new URL(login.headers.get("Location")!);
    expect(authorize.searchParams.get("redirect_uri")).toBe(
      `${shellUrl}/auth/callback`,
    );
    // A Bridged Shell's own sign-in comes back to an Own URL.
    expect(callback.headers.get("Location")).toBe(`${workerUrl}/jobs`);
    const logout = await auth.handler(
      new Request(`${shellUrl}/auth/logout`, {
        method: "POST",
        headers: { Origin: shellUrl },
      }),
    );
    expect(logout.status).toBe(302);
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
      const { passed, response } = await requireSignInFor(
        options,
        new Request(`${shellUrl}/worker`, {
          headers: { "Sec-Fetch-Dest": "document" },
        }),
      );

      expect(passed).toBe(false);
      expect(response.status).toBe(500);
      expect(await response.text()).toMatch(/sign-in isn't configured/i);
    }
  });

  it("refuses sign-in too", async () => {
    for (const options of unconfigured) {
      const response = await authFor(options).handler(
        new Request(`${shellUrl}/auth/login?returnTo=/`),
      );

      expect(response.status).toBe(500);
      expect(await response.text()).toMatch(/sign-in isn't configured/i);
    }
  });
});

const bob = { sub: "auth0|bob", name: "Bob", email: "bob@example.com" };
/** A User FGA doesn't say is an Administrator. */
const dave = { sub: "auth0|dave", name: "Dave", email: "dave@example.com" };

/**
 * FGA's `administrator` on `platform:poc`, standing in for `@poc/fga`'s
 * `administratorCheck`: answers from a set of emails, recording each one
 * asked about, and rejects while `unavailable`, with an error naming the
 * email, as an SDK error holding the request would.
 */
function fgaAdministrators(emails: string[]) {
  const fga = {
    emails: new Set(emails),
    asked: [] as string[],
    unavailable: false,
    async isAdministrator(email: string) {
      fga.asked.push(email);
      if (fga.unavailable) throw new Error(`FGA didn't answer for ${email}`);
      return fga.emails.has(email);
    },
  };
  return fga;
}

/** For `JSON.stringify`: an Error's name, message and stack, which it skips. */
function errorFields(_key: string, value: unknown) {
  return value instanceof Error
    ? { name: value.name, message: value.message, stack: value.stack }
    : value;
}

/** An Impersonation record in memory, standing in for the DynamoDB table. */
function inMemoryImpersonations(): ImpersonationRecord & {
  running: Map<string, User>;
} {
  const running = new Map<string, User>();
  return {
    running,
    async read(sid) {
      return running.get(sid);
    },
    async start(sid, user) {
      running.set(sid, user);
    },
    async end(sid) {
      running.delete(sid);
    },
  };
}

/** The dev tenant's Users, standing in for the Management API. */
function inMemoryUsers(
  initial: TenantUser[],
): UserLookup & { users: TenantUser[] } {
  const lookup: UserLookup & { users: TenantUser[] } = {
    users: initial,
    async byEmail(emails) {
      return emails.map((email) => ({
        email,
        user: lookup.users.find((user) => user.email === email),
      }));
    },
  };
  return lookup;
}

const bobInTenant: TenantUser = {
  id: bob.sub,
  name: bob.name,
  email: bob.email,
  blocked: false,
};

describe("Impersonation", () => {
  const listed = [bob.email, "nobody@example.com"];

  async function setUpImpersonation(
    options: Partial<AuthOptions> = {},
    { administrators = [alice.email] } = {},
  ) {
    const impersonations = inMemoryImpersonations();
    const users = inMemoryUsers([bobInTenant]);
    const fga = fgaAdministrators(administrators);
    const set = await setUp({
      impersonatable: listed,
      impersonationRecord: { name: "impersonation-record" },
      impersonationLookup: {
        domain: "tenant.example",
        clientId: "lookup",
        clientSecret: "lookup-secret",
      },
      impersonations,
      userLookup: users,
      isAdministrator: fga.isAdministrator,
      ...options,
    });
    const url = set.settings.url!;

    /** Signs in as `user`, answering with the Session's cookie. */
    async function cookieFor(user: FakeUser = alice, sid = "sid-1") {
      return cookieHeader(setCookies(await set.signIn("/", user, sid)));
    }

    /** What the middleware hands on for a page, with this cookie. */
    function page(cookie: string) {
      return requireSignInFor(
        set.settings,
        new Request(`${url}/worker`, {
          headers: { "Sec-Fetch-Dest": "document", Cookie: cookie },
        }),
      );
    }

    function post(
      path: string,
      cookie: string,
      form: Record<string, string>,
      origin: string | null = url,
    ) {
      return set.auth.handler(
        new Request(`${url}${path}`, {
          method: "POST",
          headers: {
            Cookie: cookie,
            ...(origin !== null && { Origin: origin }),
          },
          body: new URLSearchParams(form),
        }),
      );
    }

    return {
      ...set,
      users,
      fga,
      impersonations,
      cookieFor,
      page,
      start: (cookie: string, email = bob.email, origin?: string | null) =>
        post("/auth/impersonation", cookie, { email }, origin),
      switchBack: (
        cookie: string,
        returnTo = `${url}/worker/jobs`,
        origin?: string | null,
      ) => post("/auth/impersonation/end", cookie, { returnTo }, origin),
      list: (cookie: string) =>
        set.auth.handler(
          new Request(`${url}/auth/impersonation`, {
            headers: { Cookie: cookie },
          }),
        ),
    };
  }

  const bobAsUser: User = {
    id: bob.sub,
    name: bob.name,
    email: bob.email,
  };
  const aliceAsUser: User = {
    id: alice.sub,
    name: alice.name,
    email: alice.email,
  };

  it("is offered to an Administrator, as FGA says, who is still themselves", async () => {
    const { cookieFor, page, fga } = await setUpImpersonation();

    const { user, impersonation } = await page(await cookieFor());

    expect(user).toEqual(aliceAsUser);
    expect(impersonation).toEqual({ offered: true });
    expect(fga.asked).toEqual([alice.email]);
  });

  it("isn't offered to a User who isn't an Administrator", async () => {
    const { cookieFor, page } = await setUpImpersonation();

    const { impersonation } = await page(await cookieFor(dave));

    expect(impersonation).toEqual({ offered: false });
  });

  it("goes by FGA alone", async () => {
    const { cookieFor, page, start, list } = await setUpImpersonation(
      {},
      { administrators: [] },
    );
    const cookie = await cookieFor();

    expect((await page(cookie)).impersonation).toEqual({ offered: false });
    expect((await start(cookie)).status).toBe(403);
    expect((await list(cookie)).status).toBe(403);
  });

  describe("when FGA is unavailable", () => {
    it("refuses to start, with an error, logging no email, and starts nothing", async () => {
      const { cookieFor, page, start, fga, impersonations } =
        await setUpImpersonation();
      const cookie = await cookieFor();
      fga.unavailable = true;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const started = await start(cookie);

      expect(started.status).toBe(503);
      expect(await started.text()).toMatch(/try again/i);
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls, errorFields)).not.toContain(
        alice.email,
      );
      log.mockRestore();
      expect(impersonations.running.size).toBe(0);
      fga.unavailable = false;
      expect((await page(cookie)).user).toEqual(aliceAsUser);
    });

    it("refuses the list, with an error", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const { cookieFor, list, fga } = await setUpImpersonation();
      const cookie = await cookieFor();
      fga.unavailable = true;

      expect((await list(cookie)).status).toBe(503);
      expect(error).toHaveBeenCalledWith(
        "Couldn't ask whether the User is an Administrator: Error",
      );
    });

    it("doesn't offer it, but lets the page through, logging no email", async () => {
      const { cookieFor, page, fga } = await setUpImpersonation();
      const cookie = await cookieFor();
      fga.unavailable = true;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const { passed, impersonation } = await page(cookie);

      expect(passed).toBe(true);
      expect(impersonation).toEqual({ offered: false });
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls, errorFields)).not.toContain(
        alice.email,
      );
      log.mockRestore();
    });
  });

  it("hands on the Impersonated User, and the Impersonator, once started, from the Shell's /", async () => {
    const { cookieFor, page, start } = await setUpImpersonation();
    const cookie = await cookieFor();

    const started = await start(cookie);

    expect(started.status).toBe(303);
    expect(started.headers.get("Location")).toBe(`${shellUrl}/`);
    const { passed, user, impersonation } = await page(cookie);
    expect(passed).toBe(true);
    expect(user).toEqual(bobAsUser);
    expect(impersonation).toEqual({
      offered: false,
      impersonator: aliceAsUser,
    });
  });

  it("records only the Impersonated User's id, name and email", async () => {
    const { cookieFor, start, impersonations } = await setUpImpersonation();
    await start(await cookieFor());

    expect(impersonations.running.get("sid-1")).toStrictEqual({
      id: bob.sub,
      name: bob.name,
      email: bob.email,
    });
  });

  it("refuses to start for a User who isn't an Administrator", async () => {
    const { cookieFor, page, start } = await setUpImpersonation();
    const cookie = await cookieFor(dave);

    const started = await start(cookie);

    expect(started.status).toBe(403);
    expect((await page(cookie)).user?.id).toBe(dave.sub);
  });

  it("refuses to start for no one signed in", async () => {
    const { start } = await setUpImpersonation();

    expect((await start("")).status).toBe(403);
  });

  it("refuses to start for an email that isn't listed, or isn't in the dev tenant", async () => {
    const { cookieFor, page, start, users } = await setUpImpersonation();
    users.users.push({
      ...bobInTenant,
      id: "auth0|eve",
      email: "eve@example.com",
    });
    const cookie = await cookieFor();

    for (const email of ["eve@example.com", "nobody@example.com", ""]) {
      const started = await start(cookie, email);
      expect(started.status, email).toBe(400);
    }
    expect((await page(cookie)).user?.id).toBe(alice.sub);
  });

  it("refuses a second Impersonation while one is running", async () => {
    const { cookieFor, page, start, users } = await setUpImpersonation({
      impersonatable: [bob.email, "carol@example.com"],
    });
    users.users.push({
      ...bobInTenant,
      id: "auth0|carol",
      name: "Carol",
      email: "carol@example.com",
    });
    const cookie = await cookieFor();
    await start(cookie);

    const again = await start(cookie, "carol@example.com");

    expect(again.status).toBe(409);
    expect((await page(cookie)).user?.id).toBe(bob.sub);
  });

  it("lists the listed Users for an Administrator, saying which can be chosen", async () => {
    const { cookieFor, list } = await setUpImpersonation();

    const response = await list(await cookieFor());

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      users: [
        { email: bob.email, name: bob.name, choosable: true },
        {
          email: "nobody@example.com",
          choosable: false,
          reason: "not in the dev tenant",
        },
      ],
    });
  });

  describe("with Users who can't be chosen listed", () => {
    const eve: TenantUser = {
      id: "auth0|eve",
      name: "Eve",
      email: "eve@example.com",
      blocked: true,
    };
    const carol: TenantUser = {
      id: "auth0|carol",
      name: "Carol",
      email: "carol@example.com",
      blocked: false,
    };
    const aliceInTenant: TenantUser = {
      id: alice.sub,
      name: alice.name,
      email: alice.email,
      blocked: false,
    };

    async function setUpListing() {
      const set = await setUpImpersonation({
        impersonatable: [
          bob.email,
          "nobody@example.com",
          eve.email,
          alice.email,
          carol.email,
        ],
      });
      set.users.users.push(eve, aliceInTenant, carol);
      return set;
    }

    it("lists each with why it can't be chosen, leaving out the Impersonator's own", async () => {
      const { cookieFor, list } = await setUpListing();

      const response = await list(await cookieFor());

      expect(await response.json()).toEqual({
        users: [
          { email: bob.email, name: bob.name, choosable: true },
          {
            email: "nobody@example.com",
            choosable: false,
            reason: "not in the dev tenant",
          },
          { email: eve.email, choosable: false, reason: "blocked" },
          { email: carol.email, name: carol.name, choosable: true },
        ],
      });
    });

    it("refuses to start for a blocked User, or the Impersonator's own", async () => {
      const { cookieFor, page, start } = await setUpListing();
      const cookie = await cookieFor();

      for (const email of [eve.email, alice.email]) {
        const started = await start(cookie, email);
        expect(started.status, email).toBe(400);
      }
      expect((await page(cookie)).user?.id).toBe(alice.sub);
    });

    it("starts for another Administrator", async () => {
      const { cookieFor, page, start } = await setUpListing();
      const cookie = await cookieFor();

      const started = await start(cookie, carol.email);

      expect(started.status).toBe(303);
      expect((await page(cookie)).user).toEqual({
        id: carol.id,
        name: carol.name,
        email: carol.email,
      });
    });
  });

  it("lists no one for a User who isn't an Administrator, or no one signed in", async () => {
    const { cookieFor, list } = await setUpImpersonation();

    expect((await list(await cookieFor(dave))).status).toBe(403);
    expect((await list("")).status).toBe(403);
  });

  it("judges an Administrator by the Session's own User, not the Impersonated one", async () => {
    const impersonations = inMemoryImpersonations();
    impersonations.running.set("sid-1", bobAsUser);
    const { cookieFor, list, start, fga } = await setUpImpersonation(
      { impersonations },
      { administrators: [bob.email] },
    );
    const cookie = await cookieFor(dave);

    expect((await start(cookie)).status).toBe(403);
    expect((await list(cookie)).status).toBe(403);
    expect(new Set(fga.asked)).toEqual(new Set([dave.email]));
  });

  it("switches back to the page it was on", async () => {
    const { cookieFor, page, start, switchBack } = await setUpImpersonation();
    const cookie = await cookieFor();
    await start(cookie);

    const back = await switchBack(cookie, `${shellUrl}/worker/jobs?q=1`);

    expect(back.status).toBe(303);
    expect(back.headers.get("Location")).toBe(`${shellUrl}/worker/jobs?q=1`);
    const { user, impersonation } = await page(cookie);
    expect(user).toEqual(aliceAsUser);
    expect(impersonation).toEqual({ offered: true });
  });

  it("switches back only to an allowed origin", async () => {
    const { cookieFor, start, switchBack } = await setUpImpersonation();
    const cookie = await cookieFor();
    await start(cookie);

    const back = await switchBack(cookie, "https://evil.example/");

    expect(back.headers.get("Location")).toBe(`${shellUrl}/`);
  });

  it("has nothing to switch back from without an Impersonation", async () => {
    const { cookieFor, switchBack } = await setUpImpersonation();

    expect((await switchBack(await cookieFor())).status).toBe(409);
    expect((await switchBack("")).status).toBe(409);
  });

  it.each(foreignOrigins)(
    "refuses to start or switch back with %s Origin, changing nothing",
    async (_, origin) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { cookieFor, page, start, switchBack } = await setUpImpersonation();
      const cookie = await cookieFor();

      const started = await start(cookie, bob.email, origin);

      expect(started.status).toBe(403);
      expect(started.headers.getSetCookie()).toEqual([]);
      expect((await page(cookie)).user).toEqual(aliceAsUser);

      await start(cookie);
      const back = await switchBack(cookie, undefined, origin);

      expect(back.status).toBe(403);
      expect(back.headers.getSetCookie()).toEqual([]);
      expect((await page(cookie)).user).toEqual(bobAsUser);
      warn.mockRestore();
    },
  );

  it("ends with the Session: the next sign-in is the Impersonator", async () => {
    const record = inMemoryRecord();
    const { cookieFor, page, start } = await setUpImpersonation({ record });
    const cookie = await cookieFor(alice, "sid-20");
    await start(cookie);
    await record.end("sid-20");

    expect((await page(cookie)).passed).toBe(false);
    const next = await cookieFor(alice, "sid-21");
    expect((await page(next)).user).toEqual(aliceAsUser);
  });

  it("fails closed when the Impersonation record can't be read", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing: ImpersonationRecord = {
      read: () => Promise.reject(new Error("table unreachable")),
      start: () => Promise.reject(new Error("table unreachable")),
      end: () => Promise.reject(new Error("table unreachable")),
    };
    const { cookieFor, page } = await setUpImpersonation({
      impersonations: failing,
    });

    const { passed, response } = await page(await cookieFor());

    expect(passed).toBe(false);
    expect(response.status).toBe(503);
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });

  describe("is off", () => {
    const off: [string, Partial<AuthOptions>][] = [
      ["without the listed emails", { impersonatable: undefined }],
      ["with none listed", { impersonatable: [] }],
      [
        "without the record's link",
        { impersonationRecord: undefined, impersonations: undefined },
      ],
      [
        "without the lookup's link",
        { impersonationLookup: undefined, userLookup: undefined },
      ],
    ];

    it.each(off)(
      "%s: it offers nothing, has no routes, and honours no record",
      async (_, options) => {
        const impersonations = inMemoryImpersonations();
        impersonations.running.set("sid-1", bobAsUser);
        const { cookieFor, page, start, list, switchBack } =
          await setUpImpersonation({ impersonations, ...options });
        const cookie = await cookieFor();

        const { user, impersonation } = await page(cookie);

        expect(user).toEqual(aliceAsUser);
        expect(impersonation).toEqual({ offered: false });
        expect((await list(cookie)).status).toBe(404);
        expect((await start(cookie)).status).toBe(404);
        expect((await switchBack(cookie)).status).toBe(404);
      },
    );
  });

  it("is honoured, but not offered, by an App under the Shell, which asks FGA nothing", async () => {
    const impersonations = inMemoryImpersonations();
    impersonations.running.set("sid-1", bobAsUser);
    const { cookieFor, page, start, list, switchBack, fga } =
      await setUpImpersonation({ ...worker, impersonations });
    const cookie = await cookieFor();

    const { user, impersonation } = await page(cookie);

    expect(user).toEqual(bobAsUser);
    expect(impersonation).toEqual({
      offered: false,
      impersonator: aliceAsUser,
    });
    expect((await list(cookie)).status).toBe(404);
    expect((await start(cookie)).status).toBe(404);
    expect((await switchBack(cookie)).status).toBe(404);
    expect(fga.asked).toEqual([]);
  });

  it("isn't started without a way to ask FGA, but a running one is honoured", async () => {
    const impersonations = inMemoryImpersonations();
    impersonations.running.set("sid-1", bobAsUser);
    const { cookieFor, page, start, list } = await setUpImpersonation({
      impersonations,
      isAdministrator: undefined,
    });
    const cookie = await cookieFor();

    expect((await page(cookie)).user).toEqual(bobAsUser);
    expect((await list(cookie)).status).toBe(404);
    expect((await start(cookie)).status).toBe(404);
  });

  it("is offered by an Isolated App, which starts it on its own / and switches back to the page", async () => {
    const { cookieFor, page, start, switchBack, list } =
      await setUpImpersonation(isolatedWorker);
    const cookie = await cookieFor();

    expect((await page(cookie)).impersonation).toEqual({ offered: true });
    expect((await list(cookie)).status).toBe(200);

    const started = await start(cookie);

    expect(started.status).toBe(303);
    expect(started.headers.get("Location")).toBe(`${workerUrl}/`);
    const impersonating = await page(cookie);
    expect(impersonating.user).toEqual(bobAsUser);
    expect(impersonating.impersonation).toEqual({
      offered: false,
      impersonator: aliceAsUser,
    });

    const back = await switchBack(cookie, `${workerUrl}/jobs?q=1`);

    expect(back.status).toBe(303);
    expect(back.headers.get("Location")).toBe(`${workerUrl}/jobs?q=1`);
    expect((await page(cookie)).user).toEqual(aliceAsUser);
  });

  it("isn't offered by an Isolated App to a User who isn't an Administrator", async () => {
    const { cookieFor, page, start } = await setUpImpersonation(isolatedWorker);
    const cookie = await cookieFor(dave);

    expect((await page(cookie)).impersonation).toEqual({ offered: false });
    expect((await start(cookie)).status).toBe(403);
  });

  it("fails closed in an App under the Shell that can't read the record", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing: ImpersonationRecord = {
      read: () => Promise.reject(new Error("table unreachable")),
      start: () => Promise.reject(new Error("table unreachable")),
      end: () => Promise.reject(new Error("table unreachable")),
    };
    const { cookieFor, page } = await setUpImpersonation({
      ...worker,
      impersonations: failing,
    });

    const { passed, response } = await page(await cookieFor());

    expect(passed).toBe(false);
    expect(response.status).toBe(503);
    expect(error).toHaveBeenCalledWith(
      "A sign-in record is unavailable",
      new Error("table unreachable"),
    );
  });
});

describe("the listed emails, from the environment", () => {
  it("are the comma-separated POC_IMPERSONATE, on a dev server only", () => {
    const env = { POC_IMPERSONATE: " bob@example.com,Carol@Example.com ,, " };

    expect(impersonatable({ env, dev: true })).toEqual([
      "bob@example.com",
      "carol@example.com",
    ]);
    expect(impersonatable({ env, dev: false })).toBeUndefined();
    expect(impersonatable({ env: {}, dev: true })).toBeUndefined();
  });
});

describe("Impersonation's options, from the runtime and the links", () => {
  const lookup = {
    domain: "tenant.example",
    clientId: "lookup",
    clientSecret: "lookup-secret",
  };

  it("are the listed emails and both links, when linked", () => {
    expect(
      impersonationOptions(
        { env: { POC_IMPERSONATE: "bob@example.com" }, dev: true },
        {
          ImpersonationRecord: { name: "impersonation-record" },
          ImpersonationLookup: lookup,
        },
      ),
    ).toEqual({
      impersonatable: ["bob@example.com"],
      impersonationRecord: { name: "impersonation-record" },
      impersonationLookup: lookup,
    });
  });

  it("leave out what isn't linked or listed", () => {
    expect(impersonationOptions({ env: {}, dev: false }, {})).toEqual({
      impersonatable: undefined,
      impersonationRecord: undefined,
      impersonationLookup: undefined,
    });
  });
});

describe("the credential's options, from the links", () => {
  it("are the stage and the Shell's signing key, in the Shell", () => {
    expect(
      credentialOptions({
        App: { name: "poc", stage: "qa" },
        CredentialSigner: { privateKey: "a-private-key" },
      }),
    ).toEqual({
      stage: "qa",
      credentialSigner: { privateKey: "a-private-key" },
      credential: undefined,
    });
  });

  it("are the stage and the public keys, in an App", () => {
    expect(
      credentialOptions({
        App: { name: "poc", stage: "qa" },
        Credential: { publicKeys: '["a-public-key"]' },
      }),
    ).toEqual({
      stage: "qa",
      credentialSigner: undefined,
      credential: { publicKeys: '["a-public-key"]' },
    });
  });

  it("leave out what isn't linked", () => {
    expect(credentialOptions({})).toEqual({
      stage: undefined,
      credentialSigner: undefined,
      credential: undefined,
    });
  });
});
