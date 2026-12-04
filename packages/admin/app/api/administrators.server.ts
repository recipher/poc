import { canSee, findApp } from "@poc/chrome/apps";
import { getUser, type User } from "@poc/auth/next.server";

import { slug } from "../frame";
import {
  type ManagementClient,
  ManagementError,
} from "../lib/management.server";
import type { ApiErrorBody } from "../lib/users";
import { management } from "../management.server";

/** What a handler of Admin's API gets besides the request. */
export interface AdministratorContext<Params> {
  /** The signed-in Administrator. */
  user: User;
  management: ManagementClient;
  /** The route's dynamic segments, decoded. */
  params: Params;
}

/** A refusal from Admin's API: `{ error }` with `status`. */
export function refuse(status: number, error: string) {
  return Response.json({ error } satisfies ApiErrorBody, { status });
}

/**
 * A route handler under `/api/*` for Administrators alone (ADR 0004's note
 * on roles): 401 without a Session, though the proxy already answers that
 * before any handler; 403 for a User who isn't one, whatever they ask; 503
 * without the Management API's link. A refusal from the Management API
 * passes on as `{ error }`: a 404 or a 409 as itself, anything else as 502.
 */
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
    if (!canSee(findApp(slug)!, user.roles)) {
      return refuse(403, "only Administrators can use Admin");
    }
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
      if (!(error instanceof ManagementError)) throw error;
      const status = [400, 404, 409].includes(error.status)
        ? error.status
        : 502;
      return refuse(status, error.message);
    }
  };
}
