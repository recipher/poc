import { vi } from "vitest";

/** A User the fake tenant holds, with the password they were given. */
export interface TenantUser {
  user_id: string;
  email: string;
  name?: string;
  email_verified: boolean;
  password: string;
  connection: string;
  blocked?: boolean;
  app_metadata?: Record<string, unknown>;
}

/**
 * A log entry the fake tenant holds: at least its id, type and date, its
 * User unless Auth0 logged none (as for an attempt by a Blocked User), and
 * whatever else Auth0 records with it.
 */
export interface TenantLog {
  log_id: string;
  user_id?: string;
  type: string;
  date: string;
  description?: string;
  [field: string]: unknown;
}

/** A field's quoted value in a log search's `q`, unescaped. */
function quoted(q: string, field: string) {
  const value = new RegExp(`${field}:"((?:[^"\\\\]|\\\\.)*)"`).exec(q)?.[1];
  return value?.replace(/\\(.)/g, "$1");
}

/**
 * The user id, description and event types a log search's `q` asks for,
 * read as Access writes it (`(user_id:"…" OR description:"…") AND
 * type:("s" OR …)`) rather than as Lucene: an entry matches with the user
 * id or the description, and one of the types.
 */
function logQuery(q: string) {
  const types = /type:\(([^)]*)\)/.exec(q)?.[1];
  return {
    userId: quoted(q, "user_id"),
    description: quoted(q, "description"),
    types: types?.match(/"[^"]*"/g)?.map((type) => type.slice(1, -1)),
  };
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
 * A fake Auth0 tenant at `https://<domain>`, behind `fetch`: hands out
 * client-credentials tokens and keeps `users`, answering the Management
 * API's lookup by email (`GET /api/v2/users-by-email`), create (`POST
 * /api/v2/users`, a 409 for an email it holds) and update of `app_metadata`
 * and `blocked` (`PATCH /api/v2/users/<id>`, metadata merged, a null
 * removing a key) from them, and one User by id (`GET /api/v2/users/<id>`).
 * It keeps `grants`, listed by User and audience a page at a time (`GET
 * /api/v2/grants`) and deleted one by one (`DELETE /api/v2/grants/<id>`, a
 * 204). The
 * Authentication API's Change Password email (`POST
 * /dbconnections/change_password`) is recorded in `passwordEmails`, not
 * sent. It keeps `logs` too, and answers the Management API's log search
 * (`GET /api/v2/logs`) from them: reading only the user id, description
 * and type list from `q`, never `details` (which Auth0 doesn't index),
 * newest first for `sort=date:-1`, paged by `page` and `per_page` (100 at
 * most, as Auth0 allows), with totals.
 *
 * `refuseNext(status, method?, path?)` answers the next call (with
 * `method` and to `path`, if given) with that status instead, as Auth0 does
 * when rate-limiting (429) or failing. `stallNext(method, path)` never
 * answers the next such call, the token's included, as a stalled Auth0
 * doesn't: it fails only once its caller's signal gives up on it, as `fetch`
 * does. `requests` records each call but
 * the token's as `METHOD path`.
 * `creating` runs just before a create is applied, to add a User
 * concurrently. Vitest restores the stubbed `fetch` before the next test (`unstubGlobals`).
 */
export function fakeAuth0Tenant({
  domain,
  users = [],
  logs = [],
  grants = [],
}: {
  domain: string;
  users?: TenantUser[];
  logs?: TenantLog[];
  grants?: TenantGrant[];
}) {
  const base = `https://${domain}`;
  const refusals: { status: number; method?: string; path?: string }[] = [];
  const stalls: { method: string; path: string }[] = [];
  const state = {
    users: [...users],
    grants: [...grants],
    requests: [] as string[],
    passwordEmails: [] as PasswordEmail[],
    creating: undefined as (() => void) | undefined,
    refuseNext(
      status: number,
      method?: "GET" | "POST" | "PATCH" | "DELETE",
      path?: string,
    ) {
      refusals.push({ status, method, path });
    },
    stallNext(method: "GET" | "POST" | "PATCH" | "DELETE", path: string) {
      stalls.push({ method, path });
    },
  };

  /** Never answers a call planned to stall. */
  async function stalled({ method, signal }: Request, path: string) {
    const index = stalls.findIndex(
      (stall) => stall.method === method && stall.path === path,
    );
    if (index < 0) return;
    stalls.splice(index, 1);
    signal.throwIfAborted();
    await new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason)),
    );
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

  function holding(email: string) {
    return state.users.filter(
      (user) => user.email.toLowerCase() === email.toLowerCase(),
    );
  }

  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.origin !== base) throw new Error(`Unexpected ${request.url}`);

      if (url.pathname === "/oauth/token") {
        await stalled(request, url.pathname);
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

      state.requests.push(`${request.method} ${url.pathname}`);
      await stalled(request, url.pathname);
      const refusal = refused(request, url.pathname);
      if (refusal) return refusal;

      if (
        request.method === "GET" &&
        url.pathname === "/api/v2/users-by-email"
      ) {
        return Response.json(
          holding(url.searchParams.get("email") ?? "").map(
            // The Management API never returns a password.
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            ({ password, ...user }) => user,
          ),
        );
      }

      if (request.method === "GET" && url.pathname === "/api/v2/logs") {
        const perPage = Number(url.searchParams.get("per_page") ?? 50);
        if (perPage > 100) {
          return Response.json(
            { statusCode: 400, message: "per_page must be at most 100" },
            { status: 400 },
          );
        }
        const { userId, description, types } = logQuery(
          url.searchParams.get("q") ?? "",
        );
        const found = logs.filter(
          (log) =>
            (userId === undefined ||
              log.user_id === userId ||
              (description !== undefined && log.description === description)) &&
            (types === undefined || types.includes(log.type)),
        );
        if (url.searchParams.get("sort") === "date:-1") {
          found.sort((a, b) => b.date.localeCompare(a.date));
        }
        const page = Number(url.searchParams.get("page") ?? 0);
        const start = page * perPage;
        const shown = found.slice(start, start + perPage);
        return Response.json({
          start,
          limit: perPage,
          length: shown.length,
          total: found.length,
          logs: shown,
        });
      }

      if (request.method === "POST" && url.pathname === "/api/v2/users") {
        const body = (await request.json()) as Omit<TenantUser, "user_id">;
        state.creating?.();
        state.creating = undefined;
        if (holding(body.email).length > 0) {
          return Response.json(
            { statusCode: 409, message: "The user already exists." },
            { status: 409 },
          );
        }
        const user = {
          ...body,
          user_id: `auth0|${state.users.length + 1}`,
        };
        state.users.push(user);
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { password, ...created } = user;
        return Response.json(created, { status: 201 });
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

      const patched = /^\/api\/v2\/users\/([^/]+)$/.exec(url.pathname);
      if (["GET", "PATCH"].includes(request.method) && patched) {
        const user = state.users.find(
          ({ user_id }) => user_id === decodeURIComponent(patched[1]),
        );
        if (!user) {
          return Response.json({ message: "Not found" }, { status: 404 });
        }
        const { app_metadata = {}, blocked } = (
          request.method === "PATCH" ? await request.json() : {}
        ) as { app_metadata?: Record<string, unknown>; blocked?: boolean };
        if (blocked !== undefined) user.blocked = blocked;
        const merged = { ...user.app_metadata, ...app_metadata };
        user.app_metadata = Object.fromEntries(
          Object.entries(merged).filter(([, value]) => value !== null),
        );
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { password, ...updated } = user;
        return Response.json(updated);
      }

      return Response.json({ message: "Not found" }, { status: 404 });
    }),
  );

  return state;
}
