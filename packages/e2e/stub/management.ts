// The stub's fake Auth0 Management API, for Access's `AccessManagement`
// client, Settings' `SettingsManagement` and Service's `ServiceManagement`:
// a client-credentials token with its client's grant's scopes, and Users
// with search and paging, and their lookup by email, in Auth0's shapes. In
// memory for the run, shared by every test, like the sign-out record. Each
// App reaches it at its link's `domain`, the stub's.

import { databaseConnection } from "@poc/auth/core/connection";
import type { StubUser } from "@poc/stub/stub";
import { randomBytes } from "node:crypto";

import {
  managementClient,
  serviceManagementClient,
  settingsManagementClient,
  stubUrl,
  users,
} from "./config.ts";

/** A User as the Management API returns one (the fields Access reads). */
export interface ManagementUser {
  user_id: string;
  email: string;
  email_verified: boolean;
  name: string;
  /** Absent until blocked, as in Auth0. */
  blocked?: boolean;
  created_at: string;
  updated_at: string;
  /** Absent until the User first signs in. */
  last_login?: string;
  logins_count: number;
}

const created = "2026-01-01T09:00:00.000Z";

/**
 * Every User the fake Management API knows, by `user_id`: alice, bob,
 * carol and hana, whose ids are their stub accounts' (their ID tokens'
 * `sub`), so they're the same Users who sign in, sixty Members, who never
 * sign in, enough for six pages of a search for "member" (three at
 * `?size=20`), and someone with no name. A change to a User reaches the search a moment later, as in
 * Auth0.
 */
export const directory = new Map<string, ManagementUser>();

/**
 * The stub's own Users, by id, as it signs them in: `users`, with the email
 * Settings has since set on any of them by `PATCH /api/v2/users/:id` (an
 * Email change, ADR 0031), so they sign in with it, as with Auth0. For the
 * run, like `directory`; `POST /__test/reset-email` puts one back.
 */
export const signInUsers: Record<string, StubUser> = Object.fromEntries(
  Object.entries(users).map(([id, user]) => [id, { ...user }]),
);

/**
 * The Users as a search sees them. Auth0's search is eventually consistent:
 * a change reaches it a moment after it reaches `directory`, which fetching
 * one User by id reads.
 */
const searchIndex = new Map<string, ManagementUser>();

/** How long a change takes to reach the search, in milliseconds. */
const searchLag = 3000;

function add(user: ManagementUser) {
  directory.set(user.user_id, user);
  searchIndex.set(user.user_id, user);
}

add({
  user_id: "alice",
  email: users.alice.email,
  email_verified: true,
  name: users.alice.name,
  created_at: created,
  updated_at: created,
  last_login: "2026-11-30T08:30:00.000Z",
  logins_count: 12,
});
add({
  user_id: "bob",
  email: users.bob.email,
  email_verified: true,
  name: users.bob.name,
  created_at: created,
  updated_at: created,
  logins_count: 0,
});
add({
  user_id: "carol",
  email: users.carol.email,
  email_verified: true,
  name: users.carol.name,
  created_at: created,
  updated_at: created,
  logins_count: 0,
});
for (let n = 1; n <= 60; n += 1) {
  const number = String(n).padStart(2, "0");
  add({
    user_id: `auth0|member${number}`,
    email: `member${number}@example.com`,
    email_verified: false,
    name: `Member ${number}`,
    created_at: created,
    updated_at: created,
    logins_count: 0,
  });
}

// Someone created without a name, after the Members so the list's first
// page is the same without them. Auth0 gives them their email as a name.
add({
  user_id: "auth0|nameless",
  email: "nameless@example.com",
  name: "nameless@example.com",
  email_verified: false,
  created_at: created,
  updated_at: created,
  logins_count: 0,
});

// `administrators.spec.ts`'s User, whom it makes an Administrator, after
// the Members too, so the list's first page is the same with her.
add({
  user_id: "hana",
  email: users.hana.email,
  email_verified: true,
  name: users.hana.name,
  created_at: created,
  updated_at: created,
  logins_count: 0,
});

/**
 * The access tokens the stub has issued to Access's, Settings' and Service's
 * clients, each with its client's scopes.
 */
const tokens = new Map<string, readonly string[]>();

/**
 * The clients the fake Management API hands tokens to, each with its
 * grant's scopes, as `infra/auth.ts` grants them.
 */
const clients = [
  {
    ...managementClient,
    scopes: [
      "read:users",
      "create:users",
      "update:users",
      "create:user_tickets",
      "read:logs",
    ],
  },
  { ...settingsManagementClient, scopes: ["read:users", "update:users"] },
  { ...serviceManagementClient, scopes: ["read:users"] },
];

export interface ManagementRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  /** Whether the body is JSON. */
  json: boolean;
  /** The `Authorization` header. */
  authorization: string | undefined;
  /** The request's JSON body, parsed, or undefined without one. */
  body: () => Promise<unknown>;
}

export interface ManagementResponse {
  status: number;
  body: unknown;
}

/** Auth0's error body: `{ statusCode, error, message, errorCode? }`. */
function error(
  status: number,
  error: string,
  message: string,
  errorCode?: string,
): ManagementResponse {
  return {
    status,
    body: { statusCode: status, error, message, errorCode },
  };
}

/** `POST /oauth/token` with `grant_type: "client_credentials"`. */
function token(body: Record<string, unknown>): ManagementResponse {
  const client = clients.find(
    ({ clientId, clientSecret }) =>
      body.client_id === clientId && body.client_secret === clientSecret,
  );
  if (!client) {
    return {
      status: 401,
      body: {
        error: "access_denied",
        error_description: "Unauthorized",
      },
    };
  }
  if (body.audience !== `${stubUrl}/api/v2/`) {
    return {
      status: 403,
      body: {
        error: "access_denied",
        error_description: `Service not found: ${String(body.audience)}`,
      },
    };
  }
  const accessToken = randomBytes(24).toString("base64url");
  tokens.set(accessToken, client.scopes);
  return {
    status: 200,
    body: {
      access_token: accessToken,
      expires_in: 86400,
      scope: client.scopes.join(" "),
      token_type: "Bearer",
    },
  };
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * A matcher for a Lucene query as Access builds it: `field:pattern` clauses
 * joined by ` OR `, with `*` wildcards and backslash escapes, matched
 * case-insensitively as Auth0 matches `name` and `email`. Enough of the
 * syntax for the suite, not all of it.
 */
function matcher(q: string) {
  const clauses = q.split(/(?<!\\) OR /).map((clause) => {
    const colon = clause.indexOf(":");
    const field = clause.slice(0, colon) as keyof ManagementUser;
    const pattern = clause
      .slice(colon + 1)
      .split(/(\\.)/)
      .map((part) =>
        part.startsWith("\\")
          ? escapeRegExp(part.slice(1))
          : part.split("*").map(escapeRegExp).join(".*"),
      )
      .join("");
    return { field, pattern: new RegExp(`^${pattern}$`, "i") };
  });
  return (user: ManagementUser) =>
    clauses.some(({ field, pattern }) => pattern.test(String(user[field])));
}

/** `GET /api/v2/users`: search, sort and page. */
function listUsers(query: URLSearchParams): ManagementResponse {
  const page = Number(query.get("page") ?? 0);
  const perPage = Number(query.get("per_page") ?? 50);
  if (page * perPage + perPage > 1000) {
    return error(
      400,
      "Bad Request",
      "You can only page through the first 1000 records.",
      "invalid_paging",
    );
  }
  const q = query.get("q");
  let found = [...searchIndex.values()];
  if (q) found = found.filter(matcher(q));
  const sort = query.get("sort");
  if (sort) {
    const [field, order] = sort.split(":") as [keyof ManagementUser, string];
    const direction = order === "-1" ? -1 : 1;
    found.sort(
      (a, b) =>
        direction *
        String(a[field] ?? "").localeCompare(String(b[field] ?? "")),
    );
  }
  const start = page * perPage;
  const users = found.slice(start, start + perPage);
  if (query.get("include_totals") !== "true")
    return { status: 200, body: users };
  return {
    status: 200,
    body: {
      start,
      limit: perPage,
      length: users.length,
      total: found.length,
      users,
    },
  };
}

/**
 * `GET /api/v2/users-by-email`: the Users with the email, matched as Auth0
 * keeps it, lowercased. The stub's own Users are in it too, by their
 * accounts' ids, though only alice, bob, carol and hana are in `directory`.
 */
function usersByEmail(query: URLSearchParams): ManagementResponse {
  const email = query.get("email")?.toLowerCase();
  if (!email) {
    return error(
      400,
      "Bad Request",
      "Query validation error",
      "invalid_query_string",
    );
  }
  const found = [...directory.values()].filter(
    (user) => user.email.toLowerCase() === email,
  );
  for (const [id, user] of Object.entries(signInUsers)) {
    if (user.email === email && !directory.has(id)) {
      found.push(stubOwn(id, user));
    }
  }
  return { status: 200, body: found };
}

/** One of the stub's own Users, as the Management API returns one. */
function stubOwn(id: string, user: StubUser): ManagementUser {
  return {
    user_id: id,
    email: user.email,
    email_verified: true,
    name: user.name,
    created_at: created,
    updated_at: created,
    logins_count: 1,
  };
}

/** `GET /api/v2/users/:id`. */
function getUser(id: string): ManagementResponse {
  const user = directory.get(id);
  if (!user) {
    return error(
      404,
      "Not Found",
      "The user does not exist.",
      "inexistent_user",
    );
  }
  return { status: 200, body: user };
}

/**
 * `POST /api/v2/users`: a new User in the database connection, never
 * signed in; Auth0's 409 for an email the directory already holds.
 */
function createUser(body: Record<string, unknown>): ManagementResponse {
  const { connection, email, name, password } = body;
  if (connection !== databaseConnection) {
    return error(
      400,
      "Bad Request",
      `Unknown connection: ${String(connection)}`,
    );
  }
  if (typeof email !== "string" || typeof password !== "string") {
    return error(400, "Bad Request", "Payload validation error");
  }
  const taken = [...directory.values()].some(
    (user) => user.email.toLowerCase() === email.toLowerCase(),
  );
  if (taken) {
    return error(
      409,
      "Conflict",
      "The user already exists.",
      "auth0_idp_error",
    );
  }
  const now = new Date().toISOString();
  const user: ManagementUser = {
    user_id: `auth0|${randomBytes(12).toString("hex")}`,
    email,
    email_verified: body.email_verified === true,
    name: typeof name === "string" ? name : email,
    created_at: now,
    updated_at: now,
    logins_count: 0,
  };
  add(user);
  return { status: 201, body: user };
}

/** `POST /api/v2/tickets/password-change`: a link at the stub. */
function passwordTicket(body: Record<string, unknown>): ManagementResponse {
  const id = body.user_id;
  if (typeof id !== "string" || !directory.has(id)) {
    return error(404, "Not Found", "User not found", "inexistent_user");
  }
  const ticket = randomBytes(16).toString("hex");
  return {
    status: 201,
    body: { ticket: `${stubUrl}/lo/reset?ticket=${ticket}#` },
  };
}

/**
 * `PATCH /api/v2/users/:id`: only `blocked`, which is all Access changes,
 * and `email`, with `email_verified` and `verify_email`, which Settings
 * changes once an Email change is confirmed (ADR 0031). Auth0 keeps
 * `blocked: false` once unblocked rather than dropping it. A stub's own
 * User (`signInUsers`) signs in with a new email from then on.
 */
function updateUser(
  id: string,
  body: Record<string, unknown>,
): ManagementResponse {
  const user = directory.get(id);
  const own = Object.hasOwn(signInUsers, id) ? signInUsers[id] : undefined;
  if (!user && !own) {
    return error(404, "Not Found", "User not found", "inexistent_user");
  }
  const { blocked, email, email_verified, verify_email, ...rest } = body;
  if (
    Object.keys(rest).length > 0 ||
    (blocked === undefined && email === undefined) ||
    (blocked !== undefined && typeof blocked !== "boolean") ||
    (email !== undefined && typeof email !== "string") ||
    (email_verified !== undefined && typeof email_verified !== "boolean") ||
    (verify_email !== undefined && typeof verify_email !== "boolean")
  ) {
    return error(
      400,
      "Bad Request",
      "Payload validation error: the stub only updates 'blocked', and 'email' with 'email_verified' and 'verify_email'.",
      "invalid_body",
    );
  }
  const newEmail = typeof email === "string" ? email.toLowerCase() : undefined;
  if (own && newEmail) own.email = newEmail;
  if (!user) return { status: 200, body: stubOwn(id, own!) };
  const updated: ManagementUser = {
    ...user,
    ...(typeof blocked === "boolean" && { blocked }),
    ...(newEmail && {
      email: newEmail,
      email_verified: email_verified === true,
    }),
    updated_at: new Date().toISOString(),
  };
  directory.set(id, updated);
  setTimeout(() => searchIndex.set(id, updated), searchLag);
  return { status: 200, body: updated };
}

/**
 * `POST /__test/reset-email` with `{ user }`: puts back the email the stub's
 * own User `user` started the run with, after a test changed it.
 */
function resetEmail(body: Record<string, unknown>): ManagementResponse {
  const id = String(body.user);
  if (!Object.hasOwn(users, id)) {
    return error(404, "Not Found", `No stub User ${id}`);
  }
  signInUsers[id].email = users[id as keyof typeof users].email;
  return { status: 200, body: stubOwn(id, signInUsers[id]) };
}

/**
 * `GET /api/v2/logs`: the log search, with totals. The stub keeps no logs,
 * since Auth0's log search lags a few seconds behind a Sign-in, so the
 * suite asserts none: every search finds nothing.
 */
function searchLogs(query: URLSearchParams): ManagementResponse {
  const page = Number(query.get("page") ?? 0);
  const perPage = Number(query.get("per_page") ?? 50);
  return {
    status: 200,
    body: {
      start: page * perPage,
      limit: perPage,
      length: 0,
      total: 0,
      logs: [],
    },
  };
}

/** Whether the User `id` is blocked, so the stub refuses to sign them in. */
export function isBlocked(id: string) {
  return directory.get(id)?.blocked === true;
}

/**
 * Answers a request to the fake Management API, or returns undefined for
 * one it doesn't handle, for oidc-provider to answer. Its token is a JSON
 * `POST /oauth/token`, which tells it apart from the packages' form-encoded
 * sign-ins at the same path.
 */
/** The scope a Management API call needs, or undefined for one it doesn't answer. */
function scopeFor(method: string, path: string): string | undefined {
  if (path === "/api/v2/logs") return "read:logs";
  if (path === "/api/v2/tickets/password-change") return "create:user_tickets";
  if (path === "/api/v2/users" && method === "POST") return "create:users";
  if (path.startsWith("/api/v2/users") && method === "PATCH") {
    return "update:users";
  }
  if (path.startsWith("/api/v2/users") && method === "GET") return "read:users";
  return undefined;
}

export async function management(
  request: ManagementRequest,
): Promise<ManagementResponse | undefined> {
  const { method, path, query, authorization } = request;

  if (method === "POST" && path === "/__test/reset-email") {
    return resetEmail((await request.body()) as Record<string, unknown>);
  }

  if (method === "POST" && path === "/oauth/token" && request.json) {
    const body = (await request.body()) as Record<string, unknown>;
    if (body.grant_type === "client_credentials") return token(body);
    return undefined;
  }

  if (!path.startsWith("/api/v2/")) return undefined;

  const bearer = authorization?.replace(/^Bearer /, "");
  const scopes = bearer ? tokens.get(bearer) : undefined;
  if (!scopes) {
    return error(401, "Unauthorized", "Invalid token", "invalid_token");
  }
  // As Auth0 does, refuse a call the token's grant doesn't cover, so a
  // client asking for more than its grant fails here too.
  const needed = scopeFor(method, path);
  if (needed && !scopes.includes(needed)) {
    return error(
      403,
      "Forbidden",
      `Insufficient scope, expected any of: ${needed}`,
      "insufficient_scope",
    );
  }

  if (method === "GET" && path === "/api/v2/users") return listUsers(query);
  if (method === "GET" && path === "/api/v2/users-by-email") {
    return usersByEmail(query);
  }
  if (method === "GET" && path === "/api/v2/logs") return searchLogs(query);

  const user = /^\/api\/v2\/users\/([^/]+)$/.exec(path);
  if (method === "GET" && user) return getUser(decodeURIComponent(user[1]));
  if (method === "PATCH" && user) {
    return updateUser(
      decodeURIComponent(user[1]),
      (await request.body()) as Record<string, unknown>,
    );
  }

  if (method === "POST" && path === "/api/v2/users") {
    return createUser((await request.body()) as Record<string, unknown>);
  }
  if (method === "POST" && path === "/api/v2/tickets/password-change") {
    return passwordTicket((await request.body()) as Record<string, unknown>);
  }

  return error(404, "Not Found", `The stub doesn't answer ${method} ${path}`);
}
