import { vi } from "vitest";

export interface TenantUser {
  user_id: string;
  email: string;
  name?: string;
  email_verified: boolean;
  app_metadata?: Record<string, unknown>;
  logins_count?: number;
  last_login?: string;
}

export interface TenantGrant {
  id: string;
  clientID: string;
  user_id: string;
  audience: string;
  scope: string[];
}

export interface PasswordEmail {
  client_id: string;
  email: string;
  connection: string;
}

/**
 * Fake Auth0 tenant behind `fetch` for `SettingsManagement` and Authentication
 * API tests. Calls to other origins pass through to the previous `fetch` so
 * `fakeNovu` stubbed first still works.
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
