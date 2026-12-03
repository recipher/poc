import type { MiddlewareFunction } from "react-router";

import type { FrameRootData } from "./app";
import { bridgeDocument } from "./bridge";
import { frameAncestors } from "./csp";
import { shellOrigin } from "./shell-origin.server";

/** What the bridge needs from the app besides its slug. */
export interface FrameOptions {
  /**
   * Auth0's sign-out for the shell's client, where the bridge sends its
   * window to finish an abandoned sign-out (ADR 0005).
   */
  signOutUrl?: string;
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
export function frameMiddleware(
  slug: string,
  { signOutUrl }: FrameOptions = {},
  env?: Record<string, string | undefined>,
): MiddlewareFunction<Response> {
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
 * An app's root loader: `export const loader = frameLoader;`. Gives
 * {@link BridgeFallback} and {@link useShellReport} the shell's origin, and
 * the bridge fallback where to finish a sign-out.
 */
export function frameLoader({ signOutUrl }: FrameOptions = {}): FrameRootData {
  return {
    shellOrigin: shellOrigin(),
    ...(signOutUrl !== undefined && { signOutUrl }),
  };
}
