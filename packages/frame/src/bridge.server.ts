import type { MiddlewareFunction } from "react-router";

import { bridgeDocument } from "./bridge";
import { platformOrigin } from "./platform.server";

/**
 * For an app's root route: answers a top-level page load with the bridge,
 * before any loader runs, so the app always appears inside the shell. Framed
 * loads, data requests and assets pass through, as does everything when the
 * app has no shell (`PLATFORM_URL` unset).
 */
export function bridgeMiddleware(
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
          Vary: "Sec-Fetch-Dest",
        },
      });
    }

    // The same URL answers with the bridge or the app depending on this
    // header, so no cache may hand one out for the other.
    const response = await next();
    response.headers.append("Vary", "Sec-Fetch-Dest");
    return response;
  };
}
