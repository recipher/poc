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
  /** Stands in for Auth0 in unit tests. */
  customFetch?: typeof fetch;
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
  const { url, auth0, client } = options;
  const signIn =
    url && auth0 && client
      ? configure({ ...options, url, auth0, client })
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

    const user = await signIn.user(newJar(request));
    if (!user) return requireSignIn(request, url);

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
    return new Response("Not found", { status: 404 });
  }

  return { middleware, handler };
}

function configure(options: {
  name: string;
  url: string;
  returnToOrigins?: string[];
  auth0: { domain: string };
  client: { clientId: string; clientSecret: string; cookieSecret: string };
  customFetch?: typeof fetch;
}) {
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

  return {
    /** The User from this request's Session cookie, if it has one. */
    async user(jar: CookieJar): Promise<User | undefined> {
      const state = await stateStore.get(sessionCookie, jar).catch((error) => {
        // Past its hour: the cookie's own expiry, checked on decryption.
        if (error?.code === "ERR_JWT_EXPIRED") return undefined;
        throw error;
      });
      const claims = state?.user;
      if (!claims) return undefined;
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
