import type { MiddlewareFunction } from "react-router";

import { bridgeDocument } from "./bridge";
import { platformOrigin } from "./platform.server";

/**
 * For an app's root route, so the app lives inside the shell at the shell's
 * URL and its own:
 *
 * - A top-level page load gets the bridge, before any loader runs.
 * - Everything else passes through, framable only by the shell and by this
 *   app's own bridge (which is the shell's parent, so also an ancestor).
 *
 * Without a shell (`PLATFORM_URL` unset) the app is left alone.
 */
export function shellMiddleware(
  slug: string,
  env?: Record<string, string | undefined>,
): MiddlewareFunction<Response> {
  return async ({ request }, next) => {
    const origin = platformOrigin(env);
    if (!origin) return next();

    if (
      request.method === "GET" &&
      request.headers.get("Sec-Fetch-Dest") === "document"
    ) {
      return new Response(bridgeDocument({ platformOrigin: origin, slug }), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": "frame-ancestors 'none'",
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

/** A CSP allowing only `sources` to frame the page. */
export function frameAncestors(sources: string[]): string {
  return `frame-ancestors ${sources.join(" ")}`;
}
