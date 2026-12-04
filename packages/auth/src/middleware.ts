import { type MiddlewareFunction, redirectDocument } from "react-router";

import { signInUrl } from "@poc/frame/message";

import { type Client, RecordError } from "./core/client";
import { newJar, withCookies } from "./core/cookies";
import {
  notConfigured,
  recordUnavailable,
  redirect,
  signInPage,
} from "./core/pages";
import { type User, userContext } from "./user";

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
 * An Isolated App, which has no Shell to ask, signs in at the top level even
 * when framed: it lets nothing frame it anyway (ADR 0006).
 *
 * `page` is React Router's URL for the request: a data request's URL without
 * its `.data` suffix or `_routes`.
 */
function requireSignIn(client: Client, request: Request, page: URL) {
  const dest = request.headers.get("Sec-Fetch-Dest");
  if (
    client.can.silentSignIn &&
    request.method === "GET" &&
    dest === "iframe"
  ) {
    return redirect(`${signInUrl("", page.href)}&prompt=none`);
  }
  const isData =
    dest === "empty" || new URL(request.url).pathname.endsWith(".data");
  if (request.method === "GET" && !isData) {
    return signInPage(page.href);
  }
  return redirectDocument(page.pathname + page.search);
}

/**
 * First in the root's middleware. Puts the User in context, or sends a
 * signed-out request to sign in. `/auth/*` passes through untouched.
 * Without `client` (sign-in isn't configured) it refuses every page.
 */
export function createMiddleware(
  client: Client | undefined,
): MiddlewareFunction<Response> {
  return async ({ request, url, context }, next) => {
    if (!client) return notConfigured();
    if (new URL(request.url).pathname.startsWith("/auth/")) return next();

    const jar = newJar(request);
    let user: User | undefined;
    try {
      user = await client.user(jar);
    } catch (error) {
      if (error instanceof RecordError) return recordUnavailable(error.cause);
      throw error;
    }
    // An ended Session's cookie is cleared on the way.
    if (!user) return withCookies(requireSignIn(client, request, url), jar);

    context.set(userContext, user);
    return next();
  };
}
