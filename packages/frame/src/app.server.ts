import type { MiddlewareFunction } from "react-router";

import type { FrameRootData } from "./app";
import { bridgeDocument, bridgeFallbackScript } from "./bridge";
import { frameAncestors } from "./csp";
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
  /** Stands in for `process.env` in unit tests. */
  env?: Record<string, string | undefined>;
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
 * frame the app: it can't tell the shell from any other site.
 *
 * React Router runs root middleware only for paths some route matches, so the
 * app needs a catch-all route too.
 */
export function frameMiddleware({
  slug,
  signOutUrl,
  env,
}: FrameOptions): MiddlewareFunction<Response> {
  return async ({ request }, next) => {
    const origin = shellOrigin(env);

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
 * For an app's root loader, spread into what it returns:
 * `return { ...frameLoader(frame), … }`. Gives {@link useShellReport} the
 * shell's origin, and {@link BridgeFallback} its script.
 *
 * The script is built here, on the server only, and the browser hydrates it
 * from the loader's data. It embeds the bridge's source, which the server's
 * and the browser's builds would otherwise each serialise their own way.
 */
export function frameLoader({
  slug,
  signOutUrl,
  env,
}: FrameOptions): FrameRootData {
  const origin = shellOrigin(env);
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
