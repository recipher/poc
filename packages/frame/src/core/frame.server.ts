import { bridgeDocument, bridgeFallbackScript } from "../bridge";
import { frameAncestors } from "../csp";
import { currentRuntime, isolated, type Runtime } from "../isolation.server";
import { shellOrigin } from "../shell-origin.server";

/**
 * How an App is framed: the same for {@link frameStep} and {@link frameData},
 * so an adapter can build it once and pass it to both.
 */
export interface FrameOptions {
  /** The App's slug in the Shell, e.g. `worker` for `/worker/*`. */
  slug: string;
  /**
   * Auth0's sign-out for the Shell's client, where the Bridge sends its
   * window to finish an abandoned sign-out (ADR 0005): `auth.signOutUrl`.
   */
  signOutUrl?: string;
  /**
   * Every App's slug in the Shell, the Apps a link may leave the Bridge for:
   * `@poc/chrome`'s `apps`' slugs, passed in so `@poc/frame` needn't depend
   * on `@poc/chrome`.
   */
  appSlugs: readonly string[];
  /** Stands in for this server's environment in unit tests. */
  runtime?: Runtime;
}

/** What an App's root hands its page: see {@link frameData}. */
export interface FrameRootData {
  /** Undefined without a Shell, or in Isolation (ADR 0006). */
  shellOrigin: string | undefined;
  /** The Bridge fallback's script, when there's a Shell. */
  bridgeFallback?: string;
}

/**
 * What one step of an App's request handling decides: answer the request
 * with `response`, or let it through to the App and add `headers` to the
 * App's response ({@link withHeaders}).
 */
export type Step = { response: Response } | { headers: Headers };

/**
 * Adds a step's `headers` to `response`, replacing each one but `Vary`,
 * which it adds to. Returns `response`.
 */
export function withHeaders(response: Response, headers: Headers): Response {
  headers.forEach((value, name) => {
    if (name === "vary") response.headers.append(name, value);
    else response.headers.set(name, value);
  });
  return response;
}

/**
 * The Shell's origin, except in Isolation (ADR 0006), where the App has no
 * Shell even if `SHELL_URL` is set.
 */
function shellOriginUnlessIsolated(runtime = currentRuntime()) {
  return isolated(runtime) ? undefined : shellOrigin(runtime.env);
}

function csp(sources: string[]) {
  return new Headers({ "Content-Security-Policy": frameAncestors(sources) });
}

/**
 * Framing, for every request to an App, so it lives inside the Shell at the
 * Shell URL and its Own URL:
 *
 * - A top-level page load gets the Bridge, before anything renders, except
 *   on sign-in's own `/auth/*` pages.
 * - Everything else passes through, framable only by the Shell and by this
 *   App's own Bridge (which is the Shell's parent, so also an ancestor).
 *
 * Without a Shell (`SHELL_URL` unset) there's no Bridge, and nothing may
 * frame the App: it can't tell the Shell from any other site. The same goes
 * in Isolation, where the App draws its own navigation and Shell header, so the
 * Shell mustn't frame it either.
 */
export function frameStep(request: Request, options: FrameOptions): Step {
  const { slug, signOutUrl, appSlugs, runtime } = options;
  const origin = shellOriginUnlessIsolated(runtime);

  if (!origin) return { headers: csp(["'none'"]) };

  if (
    request.method === "GET" &&
    request.headers.get("Sec-Fetch-Dest") === "document" &&
    // A top-level return to sign-in's callback isn't a page to bridge.
    !new URL(request.url).pathname.startsWith("/auth/")
  ) {
    const bridge = bridgeDocument({
      shellOrigin: origin,
      slug,
      signOutUrl,
      appSlugs,
    });
    return {
      response: new Response(bridge, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": frameAncestors(["'none'"]),
          Vary: "Sec-Fetch-Dest",
        },
      }),
    };
  }

  const headers = csp(["'self'", origin]);
  // The same URL answers with the Bridge or the App depending on this
  // header, so no cache may hand one out for the other.
  headers.set("Vary", "Sec-Fetch-Dest");
  return { headers };
}

/**
 * Isolation, first for every request to an App, before sign-in: in
 * Isolation, lets nothing frame any response, including the sign-in pages
 * and redirects that answer before {@link frameStep} runs. In Shell mode it
 * does nothing.
 *
 * It also sends a request at any hostname but `APP_URL`'s (such as the
 * `localhost` the dev server prints) to the same path there: sign-in's
 * cookies belong to one hostname, and Auth0 calls back to `APP_URL`'s, so a
 * sign-in started anywhere else would find no transaction.
 *
 * `runtime` stands in for this server's environment in unit tests.
 */
export function isolationStep(
  request: Request,
  runtime: Runtime = currentRuntime(),
): Step {
  if (!isolated(runtime)) return { headers: new Headers() };
  const headers = csp(["'none'"]);
  const redirect = elsewhere(request, runtime.env.APP_URL);
  return redirect ? { response: withHeaders(redirect, headers) } : { headers };
}

/** A redirect to `request`'s path at `appUrl`, if it isn't already there. */
function elsewhere(request: Request, appUrl: string | undefined) {
  if (!appUrl) return undefined;
  const url = new URL(request.url);
  const own = new URL(appUrl);
  if (url.host === own.host) return undefined;
  return new Response(null, {
    status: 302,
    headers: { Location: new URL(url.pathname + url.search, own).href },
  });
}

/**
 * What an App's page needs from its server to talk to the Shell: the Shell's
 * origin, for the App-side hooks, and the Bridge fallback's script.
 *
 * The script is built on the server only, and the browser hydrates it from
 * the server's data. It embeds the Bridge's source, which the server's and
 * the browser's builds would otherwise each serialise their own way.
 */
export function frameData(options: FrameOptions): FrameRootData {
  const { slug, signOutUrl, appSlugs, runtime } = options;
  const origin = shellOriginUnlessIsolated(runtime);
  return {
    shellOrigin: origin,
    ...(origin && {
      bridgeFallback: bridgeFallbackScript({
        shellOrigin: origin,
        slug,
        signOutUrl,
        appSlugs,
      }),
    }),
  };
}
