import { vi } from "vitest";

/** A User the fake tenant holds, in the Management API's shape. */
export interface TenantUser {
  user_id: string;
  email: string;
  name?: string;
  email_verified: boolean;
  app_metadata?: Record<string, unknown>;
  /** Absent, as in Auth0, until the User first signs in. */
  logins_count?: number;
  last_login?: string;
}

/** A User's grant, in the Management API's shape. */
export interface TenantGrant {
  id: string;
  clientID: string;
  user_id: string;
  audience: string;
  scope: string[];
}

/** A Change Password email requested of the fake tenant: its request's body. */
export interface PasswordEmail {
  client_id: string;
  email: string;
  connection: string;
}

/**
 * A fake Auth0 tenant at `https://<domain>`, behind `fetch`, for Settings'
 * `SettingsManagement` client (on the model of Access's
 * `testing/auth0.ts`): hands out client-credentials tokens and keeps
 * `users`, answering the Management API's update of one User (`PATCH
 * /api/v2/users/<id>`, the body's fields merged in) from them, and a 404
 * for one it doesn't hold, and its lookup by email (`GET
 * /api/v2/users-by-email?email=`, matched case-insensitively, as Auth0
 * keeps emails lowercased). It keeps `grants` too, listed by User and
 * audience a page at a time (`GET /api/v2/grants`) and deleted one by one
 * (`DELETE /api/v2/grants/<id>`). The Authentication API's Change Password email
 * (`POST /dbconnections/change_password`), which needs no token, is
 * recorded in `passwordEmails`, not sent. Add the other calls as Settings
 * makes them.
 *
 * `refuseNext(status, method?, path?)` answers the next call (with
 * `method` and to `path`, if given) with that status instead, as Auth0 does
 * when rate-limiting (429) or failing. `holdNext(method?, path?)` keeps the
 * next such call waiting, as a slow Auth0 does: its `reached` resolves once
 * the call arrives, and `release()` lets it be answered. Until then it fails
 * only once its caller's signal gives up on it, as `fetch` does. `requests` records each call but
 * the token's, as `METHOD path` (decoded), and `bodies` each one's JSON
 * body, if any. A call to any other origin goes to the `fetch` it
 * replaced, so another fake (`@poc/inbox`'s `fakeNovu`) stubbed first still
 * answers its own. Vitest restores the stubbed `fetch` before the next test (`unstubGlobals`).
 */
export function fakeAuth0Tenant({
  domain,
  users = [],
  grants = [],
}: {
  domain: string;
  users?: TenantUser[];
  grants?: TenantGrant[];
}) {
  const base = `https://${domain}`;
  const refusals: { status: number; method?: string; path?: string }[] = [];
  const holds: {
    method?: string;
    path?: string;
    arrived: () => void;
    released: Promise<void>;
  }[] = [];
  const state = {
    users: users.map((user) => ({ ...user })),
    grants: grants.map((grant) => ({ ...grant })),
    requests: [] as string[],
    bodies: [] as unknown[],
    passwordEmails: [] as PasswordEmail[],
    refuseNext(
      status: number,
      method?: "GET" | "POST" | "PATCH" | "DELETE",
      path?: string,
    ) {
      refusals.push({ status, method, path });
    },
    holdNext(method?: "GET" | "POST" | "PATCH" | "DELETE", path?: string) {
      let arrived!: () => void;
      let release!: () => void;
      const reached = new Promise<void>((resolve) => (arrived = resolve));
      const released = new Promise<void>((resolve) => (release = resolve));
      holds.push({ method, path, arrived, released });
      return { reached, release };
    },
  };

  /** Waits out the hold planned for this call, if any. */
  async function held(request: Request, path: string) {
    const index = holds.findIndex(
      (hold) =>
        (!hold.method || hold.method === request.method) &&
        (!hold.path || hold.path === path),
    );
    if (index < 0) return;
    const [{ arrived, released }] = holds.splice(index, 1);
    arrived();
    request.signal.throwIfAborted();
    await Promise.race([
      released,
      new Promise((_, reject) =>
        request.signal.addEventListener("abort", () =>
          reject(request.signal.reason),
        ),
      ),
    ]);
  }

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

  const others = globalThis.fetch;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== base) return others(input, init);

      if (url.pathname === "/oauth/token") {
        return Response.json({ access_token: "token", expires_in: 86_400 });
      }

      if (
        request.method === "POST" &&
        url.pathname === "/dbconnections/change_password"
      ) {
        state.requests.push(`${request.method} ${url.pathname}`);
        const refusal = refused(request, url.pathname);
        if (refusal) return refusal;
        state.passwordEmails.push((await request.json()) as PasswordEmail);
        // Auth0 answers in plain text, whether or not the email has a User.
        return new Response(
          "We've just sent you an email to reset your password.",
        );
      }

      if (request.headers.get("Authorization") !== "Bearer token") {
        return Response.json({ message: "Invalid token" }, { status: 401 });
      }

      state.requests.push(
        `${request.method} ${decodeURIComponent(url.pathname)}`,
      );
      const body = request.body ? await request.json() : undefined;
      if (body !== undefined) state.bodies.push(body);
      await held(request, url.pathname);
      const refusal = refused(request, url.pathname);
      if (refusal) return refusal;

      if (
        request.method === "GET" &&
        url.pathname === "/api/v2/users-by-email"
      ) {
        const email = url.searchParams.get("email")?.toLowerCase();
        return Response.json(
          state.users.filter((user) => user.email.toLowerCase() === email),
        );
      }

      if (request.method === "GET" && url.pathname === "/api/v2/grants") {
        const query = url.searchParams;
        const perPage = Number(query.get("per_page") ?? 50);
        const start = Number(query.get("page") ?? 0) * perPage;
        const matches = (value: string, param: string) =>
          !query.has(param) || query.get(param) === value;
        return Response.json(
          state.grants
            .filter(
              ({ user_id, audience }) =>
                matches(user_id, "user_id") && matches(audience, "audience"),
            )
            .slice(start, start + perPage),
        );
      }
      const deleted = /^\/api\/v2\/grants\/([^/]+)$/.exec(url.pathname);
      if (request.method === "DELETE" && deleted) {
        const id = decodeURIComponent(deleted[1]);
        state.grants = state.grants.filter((grant) => grant.id !== id);
        return new Response(null, { status: 204 });
      }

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
