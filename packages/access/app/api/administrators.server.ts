import { getUser, type User } from "@poc/auth/next.server";
import { FgaUnavailable } from "@poc/fga";

import { mayUseAccess } from "../lib/gate.server";
import {
  type ManagementClient,
  ManagementError,
} from "../lib/management-client.server";
import { management } from "../lib/management.server";
import type { ApiErrorBody } from "../lib/users";

export interface AdministratorContext<Params> {
  user: User;
  management: ManagementClient;
  params: Params;
}

export function refuse(status: number, error: string) {
  return Response.json({ error } satisfies ApiErrorBody, { status });
}

function fgaUnavailable() {
  return refuse(503, "FGA is unavailable: try again in a moment");
}

/**
 * Whether `request`, if it isn't a GET or HEAD, comes from a page on
 * Access's own origin, as its browser side's are: a cross-site form or
 * fetch carrying the User's cookies isn't. It reads `Origin`, which every
 * browser sends on such a request, against `APP_URL`'s, Access's public
 * URL, which behind CloudFront the request's isn't, or, without it (`sst
 * dev`), the request's own. A missing `Origin` is refused.
 */
function fromAccess(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origin = request.headers.get("Origin");
  const own = new URL(process.env.APP_URL || request.url).origin;
  return origin === own;
}

/** Wraps `/api/*` handlers behind origin check and FGA's `mayUseAccess` gate (ADR 0036). */
export function forAdministrators<Params = Record<string, never>>(
  handler: (
    request: Request,
    context: AdministratorContext<Params>,
  ) => Promise<Response>,
) {
  return async (
    request: Request,
    { params }: { params: Promise<Params> },
  ): Promise<Response> => {
    const user = getUser(request.headers);
    if (!user) return refuse(401, "sign-in required");
    if (!fromAccess(request)) return refuse(403, "cross-origin request");
    let permitted;
    try {
      permitted = await mayUseAccess(user);
    } catch (error) {
      if (!(error instanceof FgaUnavailable)) throw error;
      return fgaUnavailable();
    }
    if (!permitted) return refuse(403, "only Administrators can use Access");
    if (!management) {
      return refuse(503, "the Management API isn't configured");
    }
    try {
      return await handler(request, {
        user,
        management,
        params: await params,
      });
    } catch (error) {
      if (error instanceof FgaUnavailable) return fgaUnavailable();
      if (!(error instanceof ManagementError)) throw error;
      const status = [400, 404, 409].includes(error.status)
        ? error.status
        : 502;
      // The page says only that something went wrong.
      if (status === 502) console.error("Auth0 refused", error);
      return refuse(status, error.message);
    }
  };
}
