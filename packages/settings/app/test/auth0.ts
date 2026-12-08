import { vi } from "vitest";

/** A User the fake tenant holds, in the Management API's shape. */
export interface TenantUser {
  user_id: string;
  email: string;
  name?: string;
  email_verified: boolean;
  app_metadata?: Record<string, unknown>;
}

/**
 * A fake Auth0 tenant at `https://<domain>`, behind `fetch`, for Settings'
 * `SettingsManagement` client (on the model of Access's
 * `testing/auth0.ts`): hands out client-credentials tokens and keeps
 * `users`, answering the Management API's update of one User (`PATCH
 * /api/v2/users/<id>`, the body's fields merged in) from them, and a 404
 * for one it doesn't hold. Add the other calls as Settings makes them.
 *
 * `refuseNext(status, method?, path?)` answers the next call (with
 * `method` and to `path`, if given) with that status instead, as Auth0 does
 * when rate-limiting (429) or failing. `requests` records each call but
 * the token's, as `METHOD path` (decoded), and `bodies` each one's JSON
 * body, if any. Call `vi.unstubAllGlobals()` after each test.
 */
export function fakeAuth0Tenant({
  domain,
  users = [],
}: {
  domain: string;
  users?: TenantUser[];
}) {
  const base = `https://${domain}`;
  const refusals: { status: number; method?: string; path?: string }[] = [];
  const state = {
    users: users.map((user) => ({ ...user })),
    requests: [] as string[],
    bodies: [] as unknown[],
    refuseNext(status: number, method?: "PATCH", path?: string) {
      refusals.push({ status, method, path });
    },
  };

  /** The refusal planned for this call, if any, as Auth0 would answer it. */
  function refused(request: Request, path: string) {
    const index = refusals.findIndex(
      (refusal) =>
        (!refusal.method || refusal.method === request.method) &&
        (!refusal.path || refusal.path === path),
    );
    if (index < 0) return undefined;
    const [{ status }] = refusals.splice(index, 1);
    return Response.json(
      { statusCode: status, message: `Refused with ${status}` },
      { status },
    );
  }

  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== base) throw new Error(`Unexpected ${request.url}`);

      if (url.pathname === "/oauth/token") {
        return Response.json({ access_token: "token", expires_in: 86_400 });
      }
      if (request.headers.get("Authorization") !== "Bearer token") {
        return Response.json({ message: "Invalid token" }, { status: 401 });
      }

      state.requests.push(
        `${request.method} ${decodeURIComponent(url.pathname)}`,
      );
      const body = request.body ? await request.json() : undefined;
      if (body !== undefined) state.bodies.push(body);
      const refusal = refused(request, url.pathname);
      if (refusal) return refusal;

      const one = /^\/api\/v2\/users\/([^/]+)$/.exec(url.pathname);
      const user =
        one &&
        state.users.find(
          ({ user_id }) => user_id === decodeURIComponent(one[1]),
        );
      if (one && !user) {
        return Response.json(
          { statusCode: 404, message: "The user does not exist." },
          { status: 404 },
        );
      }
      if (request.method === "PATCH" && user) {
        Object.assign(user, body);
        return Response.json(user);
      }

      return Response.json({ message: "Not found" }, { status: 404 });
    }),
  );

  return state;
}
