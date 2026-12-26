// What an App's endpoints for another server share: the Tools', and
// `GET /home`. Each is given its own path and its own check of a credential,
// and says for itself, in a context of its own, that one was checked, so a
// credential for one opens nothing of the other's.

import {
  type CheckedCredential,
  impersonationContext,
  sidContext,
  userContext,
} from "@poc/auth/react-router.server";
import type { MiddlewareFunction, RouterContextProvider } from "react-router";

import { credentialHeader, type ToolError } from "./envelope.ts";

type Middleware = MiddlewareFunction<Response>;

/** An endpoint's answer: JSON, never cached. */
export function json(
  body: unknown,
  status = 200,
  headers?: HeadersInit,
): Response {
  const all = new Headers(headers);
  all.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: all });
}

export const refusedWith = (
  status: number,
  error: ToolError,
  headers?: HeadersInit,
): Response => json(error, status, headers);

export const unavailable = () => refusedWith(503, { error: "unavailable" });

export const noCredential = () => refusedWith(401, { error: "credential" });

/**
 * The wrappers of a root's middleware that endpoints at the paths `isTheirs`
 * picks have in common. `what` names them in the log. A credential `check`
 * accepts is `accepted` before the rest of the middleware runs.
 */
export function credentialEndpoints({
  what,
  isTheirs,
  check,
  accepted,
  log,
}: {
  what: string;
  isTheirs: (pathname: string) => boolean;
  check: (credential: string) => Promise<CheckedCredential>;
  accepted: (
    context: Readonly<RouterContextProvider>,
    checked: CheckedCredential & { kind: "user" },
  ) => void;
  log: (message: string) => void;
}) {
  /**
   * `endpoint` at one of the endpoints, `pages` anywhere else. By the
   * request's own path: `url` has lost the `.data` that makes a request one
   * for a page's data.
   */
  const at =
    (endpoint: Middleware) =>
    (pages: Middleware): Middleware =>
    (args, next) =>
      isTheirs(new URL(args.request.url).pathname)
        ? endpoint(args, next)
        : pages(args, next);

  return {
    at,

    /** Wraps the Maintenance middleware: its 503, marked, not the page. */
    maintenance: (pages: Middleware): Middleware =>
      at(async (args, next) => {
        let open = false;
        const response = await pages(args, () => {
          open = true;
          return next();
        });
        if (open || !response) return response;
        const retryAfter = response.headers.get("Retry-After");
        return refusedWith(
          503,
          { error: "maintenance", maintenance: true },
          retryAfter ? { "Retry-After": retryAfter } : undefined,
        );
      })(pages),

    /**
     * Wraps the sign-in middleware: the credential in place of sign-in, its
     * User, `sid` and Impersonation in context as sign-in would put them. A
     * Session cookie is never read.
     */
    signIn: at(async ({ request, context }, next) => {
      const credential = request.headers.get(credentialHeader);
      if (!credential) return noCredential();
      const checked = await check(credential);
      if (checked.kind === "refused") {
        // Why, and never the credential.
        log(`${what} refused a credential: ${checked.reason}.`);
        // The App's or the platform's trouble, not the credential's: the
        // User needn't sign in again.
        return checked.reason === "unavailable" ||
          checked.reason === "not-configured"
          ? unavailable()
          : noCredential();
      }
      accepted(context, checked);
      context.set(userContext, checked.user);
      // None from the gateway, which calls for no Session (ADR 0101).
      context.set(sidContext, checked.sid ?? null);
      context.set(impersonationContext, {
        offered: false,
        impersonator: checked.impersonator,
      });
      return next();
    }),
  };
}
