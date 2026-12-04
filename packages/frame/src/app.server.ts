import type { MiddlewareFunction } from "react-router";

import type { FrameRootData } from "./app";
import { bridgeDocument, bridgeFallbackScript } from "./bridge";
import { frameAncestors } from "./csp";
import { currentRuntime, isolated, type Runtime } from "./isolation.server";
import { shellOrigin } from "./shell-origin.server";

/**
 * How an app is framed: the same for {@link frameMiddleware} and
 * {@link frameLoader}, so its root can build it once and pass it to both.
 */
export interface FrameOptions {
  /** The app's slug in the shell, e.g. `worker` for `/worker/*`. */
  slug: string;
  /**
   * Auth0's sign-out for the shell's client, where the bridge sends its
   * window to finish an abandoned sign-out (ADR 0005): `auth.signOutUrl`.
   */
  signOutUrl?: string;
  /** Stands in for this server's environment in unit tests. */
  runtime?: Runtime;
}

/**
 * The shell's origin, except in Isolation (ADR 0006), where the app has no
 * shell even if `SHELL_URL` is set.
 */
function shellOriginUnlessIsolated(runtime = currentRuntime()) {
  return isolated(runtime) ? undefined : shellOrigin(runtime.env);
}

/**
 * For an app's root route, so the app lives inside the shell at the shell's
 * URL and its own:
 *
 * - A top-level page load gets the bridge, before any loader runs, except
 *   on sign-in's own `/auth/*` pages.
 * - Everything else passes through, framable only by the shell and by this
 *   app's own bridge (which is the shell's parent, so also an ancestor).
 *
 * Without a shell (`SHELL_URL` unset) there's no bridge, and nothing may
 * frame the app: it can't tell the shell from any other site. The same goes
 * in Isolation, where the app draws its own navigation and header, so the
 * shell mustn't frame it either.
 *
 * React Router runs root middleware only for paths some route matches, so the
 * app needs a catch-all route too.
 */
export function frameMiddleware(
  options: FrameOptions,
): MiddlewareFunction<Response> {
  const { slug, signOutUrl, runtime } = options;
  return async ({ request }, next) => {
    const origin = shellOriginUnlessIsolated(runtime);

    if (!origin) {
      const response = await next();
      response.headers.set(
        "Content-Security-Policy",
        frameAncestors(["'none'"]),
      );
      return response;
    }

    if (
      request.method === "GET" &&
      request.headers.get("Sec-Fetch-Dest") === "document" &&
      // A top-level return to sign-in's callback isn't a page to bridge.
      !new URL(request.url).pathname.startsWith("/auth/")
    ) {
      const bridge = bridgeDocument({ shellOrigin: origin, slug, signOutUrl });
      return new Response(bridge, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": frameAncestors(["'none'"]),
          Vary: "Sec-Fetch-Dest",
        },
      });
    }

    const response = await next();
    response.headers.set(
      "Content-Security-Policy",
      frameAncestors(["'self'", origin]),
    );
    // The same URL answers with the bridge or the app depending on this
    // header, so no cache may hand one out for the other.
    response.headers.append("Vary", "Sec-Fetch-Dest");
    return response;
  };
}

/**
 * First in an app's root middleware, before the auth middleware: in
 * Isolation, lets nothing frame any response, including the sign-in pages
 * and redirects the auth middleware answers with before
 * {@link frameMiddleware} runs. In Shell mode it does nothing.
 *
 * It also sends a request at any hostname but `APP_URL`'s (such as the
 * `localhost` the dev server prints) to the same path there: sign-in's
 * cookies belong to one hostname, and Auth0 calls back to `APP_URL`'s, so a
 * sign-in started anywhere else would find no transaction.
 *
 * `runtime` stands in for this server's environment in unit tests.
 */
export function isolationMiddleware(
  runtime: Runtime = currentRuntime(),
): MiddlewareFunction<Response> {
  return async ({ request }, next) => {
    if (!isolated(runtime)) return next();
    const response = elsewhere(request, runtime.env.APP_URL) ?? (await next());
    response.headers.set("Content-Security-Policy", frameAncestors(["'none'"]));
    return response;
  };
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
 * For an app's root loader, spread into what it returns:
 * `return { ...frameLoader(frame), … }`. Gives {@link useShellReport} the
 * shell's origin, and {@link BridgeFallback} its script.
 *
 * The script is built here, on the server only, and the browser hydrates it
 * from the loader's data. It embeds the bridge's source, which the server's
 * and the browser's builds would otherwise each serialise their own way.
 */
export function frameLoader(options: FrameOptions): FrameRootData {
  const { slug, signOutUrl, runtime } = options;
  const origin = shellOriginUnlessIsolated(runtime);
  return {
    shellOrigin: origin,
    ...(origin && {
      bridgeFallback: bridgeFallbackScript({
        shellOrigin: origin,
        slug,
        signOutUrl,
      }),
    }),
  };
}
