import {
  CookieTransactionStore,
  ServerClient,
  StatelessStateStore,
} from "@auth0/auth0-server-js";
import {
  createContext,
  type MiddlewareFunction,
  redirectDocument,
  type RouterContextProvider,
} from "react-router";

import {
  reportRequest,
  type SignInRequired,
  signInRequired,
  signOutRequired,
} from "@poc/frame/message";

import { type CookieJar, cookieHandler, readCookies } from "./cookies";
import { loopGuardSeconds, sessionCookieSeconds } from "./lifetimes";
import { dynamoSignOutRecord, type SignOutRecord } from "./sign-out-record";

/**
 * Whether a package is the Shell or an App. It says whose sign-in a framed
 * callback asks its parent for when silent sign-in fails, and:
 *
 * - The Shell alone signs out, with `POST /auth/logout` (ADR 0005). Its own
 *   URL's `/` is where Auth0's sign-out returns.
 * - An App finishes an abandoned sign-out at Auth0, back to the Shell's `/`:
 *   `shellUrl` is its `SHELL_URL`.
 */
export type AuthRole =
  { kind: "shell" } | { kind: "app"; shellUrl: string | undefined };

/** What a package's root passes in. The library never reads links itself. */
export type AuthOptions = {
  /** The package's name, which names its cookies: `poc_<name>_session`. */
  name: string;
  /** The package's own URL. */
  url: string | undefined;
  /** The Shell, or an App. */
  role: AuthRole;
  /** Origins besides its own that `returnTo` may point at. */
  returnToOrigins?: string[];
  /** `Resource.Auth0`, when linked. */
  auth0: { domain: string; shellClientId: string } | undefined;
  /** `Resource.<Package>Auth`, when linked. */
  client:
    | { clientId: string; clientSecret: string; cookieSecret: string }
    | undefined;
  /** `Resource.SignOutRecord`, when linked. */
  signOutRecord: { name: string } | undefined;
  /** Stands in for Auth0 in unit tests. */
  customFetch?: typeof fetch;
  /** Stands in for the sign-out record's table in unit tests. */
  record?: SignOutRecord;
};

/** The signed-in User, from this package's own ID token. */
export type User = { id: string; name: string; email: string };

const userContext = createContext<User>();

/**
 * The signed-in User, in a loader or action. Always there past the auth
 * middleware, which lets no signed-out request through.
 */
export function getUser(context: Readonly<RouterContextProvider>): User {
  return context.get(userContext);
}

/** Identity only: no API access, no refresh tokens. */
const scope = "openid profile email";

function htmlPage(title: string, body: string, status: number) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body><h1>${title}</h1><p>${body}</p></body>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

/** The sign-out record couldn't be read or written: fail closed. */
function recordUnavailable(error: unknown) {
  console.error("The sign-out record is unavailable", error);
  return htmlPage(
    "Sign-in is unavailable",
    "We couldn't check your sign-in just now. Try again in a moment.",
    503,
  );
}

function notConfigured() {
  return htmlPage(
    "Sign-in isn't configured",
    "Sign-in isn't configured on this stage, so nothing here can be shown.",
    500,
  );
}

/** This package's sign-in, coming back to `returnTo`. */
function signInPath(returnTo: string) {
  return `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Sends a top-level page load to sign in. A page rather than a redirect,
 * because the server never sees the URL's fragment: the browser adds it, so
 * sign-in comes back to the whole URL. Without script, it falls back to the
 * URL the server saw.
 */
function signInPage(url: string) {
  const script = `location.replace(${JSON.stringify("/auth/login?returnTo=")} + encodeURIComponent(${JSON.stringify(url)} + location.hash))`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Signing in…</title>
<script>${script.replaceAll("<", "\\u003c")}</script>
<noscript><meta http-equiv="refresh" content="0;url=${escapeHtml(signInPath(url))}"></noscript>
</head>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * How a signed-out request goes to sign in, by what asked for it:
 *
 * - A top-level page load goes to this package's sign-in, coming back to
 *   the page.
 * - A framed page load (a framed App, or a Bridged Shell) signs in silently,
 *   since Auth0's page can't be framed. Its hops send no Location reports.
 * - A data request or form submission reloads the document at the page it
 *   was going to, which then signs in as a page load does: at the top
 *   level, or silently in a frame. Sending it straight to sign-in would put
 *   Auth0's page in a framed App's frame, where it refuses to show. A form's
 *   input is lost.
 *
 * `page` is React Router's URL for the request: a data request's URL without
 * its `.data` suffix or `_routes`.
 */
function requireSignIn(request: Request, page: URL) {
  const dest = request.headers.get("Sec-Fetch-Dest");
  if (request.method === "GET" && dest === "iframe") {
    return new Response(null, {
      status: 302,
      headers: {
        Location: `${signInPath(page.href)}&prompt=none`,
        "Cache-Control": "no-store",
      },
    });
  }
  const isData =
    dest === "empty" || new URL(request.url).pathname.endsWith(".data");
  if (request.method === "GET" && !isData) {
    return signInPage(page.href);
  }
  return redirectDocument(page.pathname + page.search);
}

/** A response with the cookies the stores set along the way. */
function withCookies(response: Response, jar: CookieJar) {
  for (const cookie of jar.setCookies) {
    response.headers.append("Set-Cookie", cookie);
  }
  return response;
}

function newJar(request: Request): CookieJar {
  return { cookies: readCookies(request), setCookies: [] };
}

/**
 * Sign-in for one package, as its own Auth0 client (ADR 0004): the
 * middleware that requires it on every page, and the `/auth/*` handler.
 */
export function createAuth(options: AuthOptions) {
  const { url, auth0, client, signOutRecord } = options;
  const record =
    options.record ??
    (signOutRecord ? dynamoSignOutRecord(signOutRecord) : undefined);
  const signIn =
    url && auth0 && client && record
      ? configure({ ...options, url, auth0, client, record })
      : undefined;
  /**
   * Auth0's sign-out for the Shell's client, coming back to the Shell's `/`:
   * where the window on top goes to finish an abandoned sign-out (ADR 0005).
   * For the Shell's framed Apps and each App's Bridge, in `@poc/frame`.
   */
  const signOutUrl = signIn?.signOutUrl;

  /**
   * First in the root's middleware. Puts the User in context, or sends a
   * signed-out request to sign in. `/auth/*` passes through untouched.
   */
  const middleware: MiddlewareFunction<Response> = async (
    { request, url, context },
    next,
  ) => {
    if (!signIn) return notConfigured();
    if (new URL(request.url).pathname.startsWith("/auth/")) return next();

    const jar = newJar(request);
    let user: User | undefined;
    try {
      user = await signIn.user(jar);
    } catch (error) {
      if (error instanceof RecordError) return recordUnavailable(error.cause);
      throw error;
    }
    // An ended Session's cookie is cleared on the way.
    if (!user) return withCookies(requireSignIn(request, url), jar);

    context.set(userContext, user);
    return next();
  };

  /** The `/auth/*` splat route's loader and action. */
  async function handler(request: Request): Promise<Response> {
    if (!signIn) return notConfigured();

    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname === "/auth/login") {
      return signIn.login(request);
    }
    if (request.method === "GET" && pathname === "/auth/callback") {
      return signIn.callback(request);
    }
    if (
      options.role.kind === "shell" &&
      request.method === "POST" &&
      pathname === "/auth/logout"
    ) {
      return signIn.logout(request);
    }
    return new Response("Not found", { status: 404 });
  }

  return { middleware, handler, signOutUrl };
}

/** What `/auth/login` remembers through Auth0, for the callback. */
type SignInState = { returnTo?: string; silent?: true };

/** How Auth0 answers a silent sign-in it can't finish without the User. */
const silentRefusals = new Set([
  "login_required",
  "consent_required",
  "interaction_required",
]);

function isSilentRefusal(error: unknown) {
  // `TokenByCodeError`, which `auth0-server-js` doesn't export.
  const { code, cause } = (error ?? {}) as {
    code?: unknown;
    cause?: { error?: unknown };
  };
  return (
    code === "token_by_code_error" &&
    typeof cause?.error === "string" &&
    silentRefusals.has(cause.error)
  );
}

/**
 * A framed callback's answer to a refused silent sign-in: asks the parent (the
 * Shell, or a Bridge) to sign in at the top level instead (ADR 0004). At the
 * top level, where nobody could, it signs in there itself.
 */
function signInRequiredPage(
  client: SignInRequired["client"],
  returnTo: string,
  parentOrigins: string[],
) {
  return askParentPage(
    "Signing in…",
    signInRequired(client, returnTo),
    signInPath(returnTo),
    parentOrigins,
  );
}

/**
 * A framed callback's answer to a silent sign-in to an ended Session (an
 * abandoned sign-out): sets no cookie, and asks the parent (the Shell, or a
 * Bridge) to finish the sign-out at Auth0 (ADR 0005), since a frame can't
 * send the top window anywhere. At the top level it goes there itself.
 */
function signOutRequiredPage(signOutUrl: string, parentOrigins: string[]) {
  return askParentPage(
    "Signing out…",
    signOutRequired,
    signOutUrl,
    parentOrigins,
  );
}

/**
 * A page that posts `message` to its parent. It posts to each origin that
 * may frame it; only the parent's gets it. It asks again when the parent says
 * it has started listening, as an App's Location report does, in case the
 * parent wasn't listening yet. At the top level, where there's no parent, it
 * goes to `topLevel` instead.
 */
function askParentPage(
  title: string,
  message: object,
  topLevel: string,
  parentOrigins: string[],
) {
  const script = `(function (message, origins, topLevel, listening) {
  if (window.parent === window) return window.location.replace(topLevel);
  function ask() {
    for (const origin of origins) window.parent.postMessage(message, origin);
  }
  window.addEventListener("message", function (event) {
    if (event.source !== window.parent || !origins.includes(event.origin)) return;
    if (event.data && event.data.type === listening) ask();
  });
  ask();
})(${[message, parentOrigins, topLevel, reportRequest.type].map((arg) => JSON.stringify(arg)).join(", ")});`;
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body><script>${script.replaceAll("<", "\\u003c")}</script></body>
</html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * The loop guard: remembers a top-level sign-in for a minute, in a cookie of
 * its own, with where it came back to.
 */
function createLoopGuard(cookie: string, secure: boolean) {
  return {
    /** After a top-level sign-in that came back to `returnTo`. */
    arm(returnTo: string, jar: CookieJar) {
      const value = JSON.stringify({ at: Date.now(), returnTo });
      cookieHandler.setCookie(
        cookie,
        encodeURIComponent(value),
        {
          path: "/",
          maxAge: loopGuardSeconds,
          httpOnly: true,
          sameSite: "lax",
          secure,
        },
        jar,
      );
    },

    /** Where the last minute's top-level sign-in came back to, if any. */
    armedFor(jar: CookieJar): string | undefined {
      try {
        const { at, returnTo } = JSON.parse(
          decodeURIComponent(jar.cookies[cookie] ?? ""),
        );
        const recent =
          typeof at === "number" && Date.now() - at < loopGuardSeconds * 1000;
        return recent && typeof returnTo === "string" ? returnTo : undefined;
      } catch {
        return undefined;
      }
    },
  };
}

/**
 * The loop guard's answer to a refused silent sign-in: a button that runs
 * the same top-level sign-in again, coming back to the same place.
 */
function signInButtonPage(returnTo: string) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Sign in</title></head>
<body>
<p>This page couldn't sign you in on its own.</p>
<form method="get" action="/auth/login" target="_top">
<input type="hidden" name="returnTo" value="${escapeHtml(returnTo)}">
<button type="submit">Sign in</button>
</form>
</body>
</html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

function configure(options: {
  name: string;
  url: string;
  role: AuthRole;
  returnToOrigins?: string[];
  auth0: { domain: string; shellClientId: string };
  client: { clientId: string; clientSecret: string; cookieSecret: string };
  record: SignOutRecord;
  customFetch?: typeof fetch;
}) {
  const { record } = options;
  const own = new URL(options.url);
  const allowedOrigins = new Set([
    own.origin,
    ...(options.returnToOrigins ?? []).map((origin) => new URL(origin).origin),
  ]);
  const sessionCookie = `poc_${options.name}_session`;
  const transactionCookie = `poc_${options.name}_tx`;
  const { cookieSecret } = options.client;
  // Who can frame this package's callback: the origins it may return to,
  // besides its own.
  const parentOrigins = [...allowedOrigins].filter(
    (origin) => origin !== own.origin,
  );
  const loopGuard = createLoopGuard(
    `poc_${options.name}_top_sign_in`,
    own.protocol === "https:",
  );
  // Auth0's sign-out for the Shell's client, the only one with an allowed
  // logout URL, back to the Shell's `/`, which means signing in again. An
  // App without `SHELL_URL` has no Shell, and comes back to its own.
  const { role } = options;
  const shell = (role.kind === "app" && role.shellUrl) || own;
  const signOutUrl = `https://${options.auth0.domain}/oidc/logout?${new URLSearchParams(
    {
      client_id: options.auth0.shellClientId,
      post_logout_redirect_uri: new URL("/", shell).href,
    },
  )}`;
  const transactionStore = new CookieTransactionStore(
    { secret: cookieSecret },
    cookieHandler,
  );

  // A stateless, encrypted cookie, chunked by the library as
  // `poc_<name>_session.0`, `.1`, …
  const stateStore = new StatelessStateStore<CookieJar>(
    {
      secret: cookieSecret,
      rolling: false,
      absoluteDuration: sessionCookieSeconds,
      cookie: { secure: own.protocol === "https:" },
    },
    cookieHandler,
  );

  const auth0 = new ServerClient<CookieJar>({
    domain: options.auth0.domain,
    clientId: options.client.clientId,
    clientSecret: options.client.clientSecret,
    authorizationParams: {
      scope,
      redirect_uri: new URL("/auth/callback", own).href,
    },
    transactionIdentifier: transactionCookie,
    stateIdentifier: sessionCookie,
    transactionStore,
    stateStore,
    customFetch: options.customFetch,
  });

  /** `returnTo` if it's on an allowed origin, otherwise this package's `/`. */
  function safeReturnTo(returnTo: string | null) {
    try {
      const url = new URL(returnTo ?? "", own);
      if (allowedOrigins.has(url.origin)) return url.href;
    } catch {
      // Not a URL: fall through to `/`.
    }
    return new URL("/", own).href;
  }

  /** This request's Session, if its cookie has one. */
  async function session(jar: CookieJar) {
    return stateStore.get(sessionCookie, jar).catch((error) => {
      // Past its hour: the cookie's own expiry, checked on decryption.
      if (error?.code === "ERR_JWT_EXPIRED") return undefined;
      throw error;
    });
  }

  /** Auth0's `sid` for a Session, the same in every package's ID token. */
  function sidOf(state: Awaited<ReturnType<typeof session>>) {
    const sid = state?.internal?.sid ?? state?.user?.sid;
    return typeof sid === "string" && sid ? sid : undefined;
  }

  /** The Session the callback is about to set, from its `Set-Cookie`s. */
  async function settingSession(jar: CookieJar) {
    const cookies: Record<string, string> = {};
    for (const header of jar.setCookies) {
      const [pair] = header.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at);
      if (name.startsWith(sessionCookie)) cookies[name] = pair.slice(at + 1);
    }
    return session({ cookies, setCookies: [] });
  }

  return {
    signOutUrl,

    /**
     * The User from this request's Session cookie, if it has one and it
     * hasn't been signed out. A signed-out Session's cookie is cleared
     * through `jar`, as is one without a `sid`, which the record can't
     * vouch for. Throws a {@link RecordError} if the sign-out record can't
     * be read.
     */
    async user(jar: CookieJar): Promise<User | undefined> {
      const state = await session(jar);
      const claims = state?.user;
      if (!claims) return undefined;
      const sid = sidOf(state);
      const ended = sid
        ? await record.hasEnded(sid).catch((error) => {
            throw new RecordError(error);
          })
        : true;
      if (ended) {
        await stateStore.delete(sessionCookie, jar);
        return undefined;
      }
      return {
        id: claims.sub,
        name: String(claims.name ?? claims.email ?? claims.sub),
        email: String(claims.email ?? ""),
      };
    },

    /**
     * `GET /auth/login?returnTo=…[&prompt=none]`: starts signing in at
     * Auth0, silently with `prompt=none`.
     */
    async login(request: Request) {
      const { searchParams } = new URL(request.url);
      const returnTo = safeReturnTo(searchParams.get("returnTo"));
      const silent = searchParams.get("prompt") === "none";
      const jar = newJar(request);
      const appState: SignInState = { returnTo, ...(silent && { silent }) };
      const authorize = await auth0.startInteractiveLogin(
        {
          appState,
          ...(silent && { authorizationParams: { prompt: "none" } }),
        },
        jar,
      );
      return withCookies(
        new Response(null, {
          status: 302,
          headers: { Location: authorize.href, "Cache-Control": "no-store" },
        }),
        jar,
      );
    },

    /**
     * `POST /auth/logout`, the Shell's only: records the Session as ended,
     * so every package treats it as signed out, clears this package's
     * cookie, and signs out at Auth0, which comes back to the Shell's `/`.
     */
    async logout(request: Request) {
      const jar = newJar(request);
      const state = await session(jar).catch(() => undefined);
      const sid = sidOf(state);
      if (state?.user && !sid) {
        // A Session the record can't end: leaving for Auth0 would look like
        // a sign-out while recording nothing.
        console.error("Can't sign out a Session without a sid");
        return htmlPage(
          "Couldn't sign out",
          "We couldn't sign you out. Try again from the page you were on.",
          500,
        );
      }
      if (sid) {
        try {
          // Before anything else: leaving for Auth0 without it would leave
          // every other package signed in.
          await record.end(sid);
        } catch (error) {
          return recordUnavailable(error);
        }
      }
      await stateStore.delete(sessionCookie, jar);

      return withCookies(
        new Response(null, {
          status: 302,
          headers: { Location: signOutUrl, "Cache-Control": "no-store" },
        }),
        jar,
      );
    },

    /** `GET /auth/callback`: finishes signing in, and goes back. */
    async callback(request: Request) {
      // Hide any Session cookie it already has, so signing in starts a new
      // Session (with its own hour) instead of topping up the old one.
      const cookies = Object.fromEntries(
        Object.entries(readCookies(request)).filter(
          ([name]) => !name.startsWith(sessionCookie),
        ),
      );
      const jar: CookieJar = { cookies, setCookies: [] };
      const { search } = new URL(request.url);

      // How this sign-in started, read up front: Auth0's refusal leaves it
      // unread.
      const started = (await transactionStore
        .get(transactionCookie, jar)
        .catch(() => undefined)) as { appState?: SignInState } | undefined;

      let returnTo: string;
      try {
        const { appState } = await auth0.completeInteractiveLogin<SignInState>(
          new URL(`/auth/callback${search}`, own),
          jar,
        );

        // Auth0 kept a Session alive that was signed out, because the
        // sign-out was abandoned on its way there. Signing in to it would
        // undo the sign-out, so set no cookie and finish it instead.
        const sid = sidOf(await settingSession(jar));
        // The middleware would clear a Session without one, and send it
        // straight back here.
        if (!sid) throw new Error("Auth0's ID token has no sid");
        let ended: boolean;
        try {
          ended = await record.hasEnded(sid);
        } catch (error) {
          return recordUnavailable(error);
        }
        if (ended) {
          jar.setCookies = jar.setCookies.filter(
            (header) => !header.startsWith(sessionCookie),
          );
          const response = appState?.silent
            ? signOutRequiredPage(signOutUrl, parentOrigins)
            : new Response(null, {
                status: 302,
                headers: { Location: signOutUrl, "Cache-Control": "no-store" },
              });
          return withCookies(response, jar);
        }

        returnTo = safeReturnTo(appState?.returnTo ?? null);
        if (!appState?.silent) loopGuard.arm(returnTo, jar);
      } catch (error) {
        if (started?.appState?.silent && isSilentRefusal(error)) {
          await transactionStore.delete(transactionCookie, jar);
          // Signed in at the top level moments ago, and still refused: asking
          // again would loop, so let the User go round once more by hand.
          const topLevel = loopGuard.armedFor(jar);
          const response = topLevel
            ? signInButtonPage(safeReturnTo(topLevel))
            : signInRequiredPage(
                role.kind,
                safeReturnTo(started.appState.returnTo ?? null),
                parentOrigins,
              );
          return withCookies(response, jar);
        }
        console.error("Sign-in failed", error);
        return htmlPage(
          "Couldn't sign in",
          "We couldn't sign you in. Try again from the page you were on.",
          500,
        );
      }

      return withCookies(
        new Response(null, {
          status: 302,
          headers: { Location: returnTo, "Cache-Control": "no-store" },
        }),
        jar,
      );
    },
  };
}

/** The sign-out record couldn't be read. */
class RecordError extends Error {
  constructor(cause: unknown) {
    super("The sign-out record couldn't be read", { cause });
  }
}
