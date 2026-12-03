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

import { type CookieJar, cookieHandler, readCookies } from "./cookies";
import { sessionCookieSeconds } from "./lifetimes";
import { dynamoSignOutRecord, type SignOutRecord } from "./sign-out-record";

/** What a package's root passes in. The library never reads links itself. */
export type AuthOptions = {
  /** The package's name, which names its cookies: `poc_<name>_session`. */
  name: string;
  /** The package's own URL. */
  url: string | undefined;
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
  /**
   * Whether this package signs out, with `POST /auth/logout`: the Shell
   * only (ADR 0005).
   */
  ownsSignOut?: boolean;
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
 * - A data request or form submission reloads the document at sign-in, so
 *   React Router leaves the page, coming back to the page it was going to.
 *   A form's input is lost.
 *
 * `page` is React Router's URL for the request: a data request's URL without
 * its `.data` suffix.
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
  return redirectDocument(signInPath(page.href));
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
      options.ownsSignOut &&
      request.method === "POST" &&
      pathname === "/auth/logout"
    ) {
      return signIn.logout(request);
    }
    return new Response("Not found", { status: 404 });
  }

  return { middleware, handler };
}

function configure(options: {
  name: string;
  url: string;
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
  const { cookieSecret } = options.client;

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
    transactionIdentifier: `poc_${options.name}_tx`,
    stateIdentifier: sessionCookie,
    transactionStore: new CookieTransactionStore(
      { secret: cookieSecret },
      cookieHandler,
    ),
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

  return {
    /**
     * The User from this request's Session cookie, if it has one and it
     * hasn't been signed out. A signed-out Session's cookie is cleared
     * through `jar`. Throws a {@link RecordError} if the sign-out record
     * can't be read.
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
        : false;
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
      const authorize = await auth0.startInteractiveLogin(
        {
          appState: { returnTo },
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
      const sid = sidOf(await session(jar).catch(() => undefined));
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

      const logout = new URL(`https://${options.auth0.domain}/oidc/logout`);
      logout.searchParams.set("client_id", options.auth0.shellClientId);
      logout.searchParams.set(
        "post_logout_redirect_uri",
        new URL("/", own).href,
      );
      return withCookies(
        new Response(null, {
          status: 302,
          headers: { Location: logout.href, "Cache-Control": "no-store" },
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

      let returnTo: string;
      try {
        const { appState } = await auth0.completeInteractiveLogin<{
          returnTo?: string;
        }>(new URL(`/auth/callback${search}`, own), jar);
        returnTo = safeReturnTo(appState?.returnTo ?? null);
      } catch (error) {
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
