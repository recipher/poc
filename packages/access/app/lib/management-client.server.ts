/**
 * Auth0's Management API, as Access's own machine-to-machine client (ADR
 * 0008), over plain `fetch`: a client-credentials token, kept until shortly
 * before it expires, and the calls Access makes with it. Only Access's route
 * handlers use it, so only on the server.
 */

import { databaseConnection } from "@poc/auth/core/connection";
import { randomBytes } from "node:crypto";

/** The `AccessManagement` link: the tenant's canonical domain, and the client. */
export interface ManagementLink {
  domain: string;
  clientId: string;
  clientSecret: string;
}

/** A User as the Management API returns one: the fields Access reads. */
export interface ManagementUser {
  user_id: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  /** Absent until blocked. */
  blocked?: boolean;
  created_at?: string;
  /** Absent until the User first signs in. */
  last_login?: string;
  logins_count?: number;
  /** What Access marks the User with, such as a new Owner's pending email. */
  app_metadata?: Record<string, unknown>;
}

/** A User to create: see `createUser`. */
export interface NewUser {
  email: string;
  name?: string;
  password?: string;
  emailVerified?: boolean;
  appMetadata?: Record<string, unknown>;
}

/** A page of a search: `GET /api/v2/users` with `include_totals`. */
export interface ManagementUserPage {
  start: number;
  limit: number;
  length: number;
  total: number;
  users: ManagementUser[];
}

/**
 * A log entry as the Management API returns one: the fields Access reads.
 * Auth0 leaves out what it doesn't know, such as where an IP address is.
 */
export interface ManagementLog {
  log_id: string;
  /** ISO date. */
  date: string;
  /** The event type's code, such as `s` or `fp`: see {@link signInTypes}. */
  type: string;
  /** The User's id: none on an attempt by a Blocked User. */
  user_id?: string;
  /** Auth0's description, such as "Wrong email or password.". */
  description?: string;
  /** The request: on an attempt by a Blocked User, the username typed. */
  details?: { body?: { username?: string } };
  client_name?: string;
  ip?: string;
  /** Auth0's parse of the user agent, such as "Chrome 131.0.0 / Mac OS 10.15.7". */
  user_agent?: string;
  location_info?: { city_name?: string; country_name?: string };
}

/** A page of a log search: `GET /api/v2/logs` with `include_totals`. */
export interface ManagementLogPage {
  start: number;
  limit: number;
  length: number;
  total: number;
  logs: ManagementLog[];
}

/** The log event type of a Sign-in that succeeded. */
const succeededSignInType = "s";

/**
 * The log event types that count as a Sign-in, from Auth0's log event type
 * codes: success, every failed login, and every login refused, for a leaked
 * password, for the Organization, or because the User or their IP address
 * is blocked (an attempt by a User an Administrator blocked is a failed
 * login, `f`, whose description says they're blocked). Not silent auth
 * (`ssa`, `fsa`), MFA (`gd_…`), sign-ups (`fs`, `signup_pwd_leak`),
 * sign-outs (`slo`, `flo`), token exchanges (`seacft`, `feacft`, …) or
 * password changes (`scp`, `fcp`, …).
 */
export const signInTypes = [
  succeededSignInType,
  "f", // Failed login
  "fp", // Incorrect password
  "fu", // Invalid email or username
  "fc", // Failed by connector: gone from Auth0's list, kept for older entries
  "fco", // Failed by CORS
  "fcoa", // Failed cross-origin authentication
  "fens", // Failed native social login
  "organization_access_denied", // The Organization isn't allowed the App
  "pwd_leak", // Refused for a leaked password
  "limit_wc", // IP address blocked after too many failed logins
  "limit_mu", // IP address blocked after too many attempts on many Users
  "limit_sul", // User blocked after too many failed logins
] as const;

/** Whether a Sign-in of log event `type` succeeded. */
export function signInSucceeded(type: string) {
  return type === succeededSignInType;
}

/** Auth0's description of an attempt by a Blocked User. */
const blockedDescription = "user is blocked";

/**
 * The Lucene query for a User's Sign-ins in the log search: their user id,
 * quoted, or any attempt by a Blocked User, and the {@link signInTypes}.
 * Auth0 logs an attempt by a Blocked User with no user id or user name,
 * only the username typed, in `details`, which log search doesn't index:
 * so it asks for every such attempt, and {@link isUsersSignIn} picks out
 * the User's.
 */
export function signInsLogQuery(userId: string) {
  const id = userId.replace(/["\\]/g, "\\$&");
  const types = signInTypes.map((type) => `"${type}"`).join(" OR ");
  return `(user_id:"${id}" OR description:"${blockedDescription}") AND type:(${types})`;
}

/**
 * Whether a log entry {@link signInsLogQuery} found is the User's: theirs
 * by id, or, with no id, an attempt by a Blocked User whose username typed
 * is their email, in any case, as Auth0 matches it at sign-in.
 */
function isUsersSignIn(log: ManagementLog, userId: string, email?: string) {
  if (log.user_id !== undefined) return log.user_id === userId;
  return (
    email !== undefined &&
    log.description === blockedDescription &&
    log.details?.body?.username?.toLowerCase() === email.toLowerCase()
  );
}

/** The most log entries the log search gives a page. */
const logsPerPage = 100;

/**
 * A call the Management API refused: its status, and Auth0's message and
 * `errorCode` from the body, when it had them.
 */
export class ManagementError extends Error {
  // Plain fields, not parameter properties, so Node can strip the types when
  // the e2e stub runs `AccessSubscriber`'s handler.
  readonly status: number;
  readonly errorCode?: string;

  constructor(status: number, message: string, errorCode?: string) {
    super(message);
    this.name = "ManagementError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

/**
 * How far into a search the Management API lets a client page: the first
 * 1000 results, Users or log entries, and a 400 for a page that runs past
 * them. At ten Sign-ins a page, that's far beyond the 30 days of one User's
 * Sign-ins that Auth0 keeps.
 */
export const searchLimit = 1000;

/** Lucene's special characters, escaped in a search's text. */
const luceneSpecial = /[+\-&|!(){}[\]^"~*?:\\/ ]/g;

/**
 * The Lucene query (`search_engine=v3`) for what an Administrator typed:
 * Users whose name or email contains it, or, under three characters (a
 * leading wildcard needs three), starts with it. Undefined for an empty
 * search, which lists everyone.
 */
export function searchQuery(text: string): string | undefined {
  const term = text.trim().replace(luceneSpecial, "\\$&");
  if (!term) return undefined;
  const pattern = text.trim().length < 3 ? `${term}*` : `*${term}*`;
  return `name:${pattern} OR email:${pattern}`;
}

/** The database connection invited Users go into: `@poc/auth`'s. */
export { databaseConnection };

/**
 * A password nobody will know, until the invited User sets their own: 32
 * random bytes, with every character class a password policy might ask
 * for.
 */
function randomPassword() {
  return `${randomBytes(32).toString("base64url")}aA1!`;
}

/** Renew the token this long before Auth0 says it expires. */
const tokenMargin = 60_000;

/**
 * A client for the Management API at `link.domain`. Each method throws a
 * {@link ManagementError} for a refusal.
 *
 * Each feature's calls go here, beside the generic `call`.
 */
export function managementClient(link: ManagementLink) {
  const base = `https://${link.domain}`;
  let token: { value: string; expires: number } | undefined;

  async function accessToken(signal?: AbortSignal) {
    if (token && token.expires > Date.now()) return token.value;
    const response = await fetch(`${base}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: link.clientId,
        client_secret: link.clientSecret,
        audience: `${base}/api/v2/`,
      }),
      signal,
    });
    if (!response.ok) throw await refusal(response);
    const { access_token, expires_in } = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    token = {
      value: access_token,
      expires: Date.now() + expires_in * 1000 - tokenMargin,
    };
    return token.value;
  }

  /**
   * `method` on `/api/v2/<path>`, with a JSON `body` if given, answering
   * with the response's JSON, or undefined for a 204, which has none. It
   * throws once `signal` aborts.
   */
  async function call<T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const response = await fetch(`${base}/api/v2/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken(signal)}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    if (!response.ok) {
      // A token revoked or rotated early: forget it, so the next call gets
      // another.
      if (response.status === 401) token = undefined;
      throw await refusal(response);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  return {
    /** Any other call, for a User's Connections (`@poc/gateway`). */
    call: (method: "GET" | "DELETE", path: string, signal?: AbortSignal) =>
      call<unknown>(method, path, undefined, signal),

    /**
     * A page (zero-based) of Users whose name or email matches `search`,
     * or of everyone without one, latest sign-in first, `perPage` to a page.
     */
    searchUsers({
      search,
      page,
      perPage,
    }: {
      search: string;
      page: number;
      perPage: number;
    }) {
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(perPage),
        include_totals: "true",
        search_engine: "v3",
        sort: "last_login:-1",
      });
      const q = searchQuery(search);
      if (q) params.set("q", q);
      return call<ManagementUserPage>("GET", `users?${params}`);
    },

    /**
     * A page (zero-based) of a User's Sign-ins, by their id and email,
     * newest first, `perPage` to a page, with the total, from the log
     * search. The search finds every User's attempts while Blocked too
     * (see {@link signInsLogQuery}), so it reads all it finds, a hundred
     * at a time, keeps the User's, and pages those. It's eventually
     * consistent: a Sign-in shows a few seconds after it happens. An
     * unknown User has none, rather than a 404. It reads only the first
     * {@link searchLimit} found.
     */
    async searchSignIns({
      userId,
      email,
      page,
      perPage,
    }: {
      userId: string;
      /** None for a User without one: then only their id finds them. */
      email?: string;
      page: number;
      perPage: number;
    }): Promise<ManagementLogPage> {
      const found: ManagementLog[] = [];
      for (let read = 0; read < searchLimit / logsPerPage; read += 1) {
        const params = new URLSearchParams({
          q: signInsLogQuery(userId),
          page: String(read),
          per_page: String(logsPerPage),
          include_totals: "true",
          sort: "date:-1",
        });
        const { logs, total } = await call<ManagementLogPage>(
          "GET",
          `logs?${params}`,
        );
        found.push(...logs);
        if (logs.length < logsPerPage || (read + 1) * logsPerPage >= total) {
          break;
        }
      }
      const theirs = found.filter((log) => isUsersSignIn(log, userId, email));
      const start = page * perPage;
      const shown = theirs.slice(start, start + perPage);
      return {
        start,
        limit: perPage,
        length: shown.length,
        total: theirs.length,
        logs: shown,
      };
    },

    /** One User, by id; a 404 if there's none. */
    getUser(id: string) {
      return call<ManagementUser>("GET", `users/${encodeURIComponent(id)}`);
    },

    /**
     * The Users with `email`, in any connection, from the Management API's
     * lookup by email, which is always current, unlike search. Empty if
     * there's none.
     */
    findUsersByEmail(email: string) {
      const params = new URLSearchParams({ email });
      return call<ManagementUser[]>("GET", `users-by-email?${params}`);
    },

    /**
     * A new User in the default database connection, with no email sent;
     * a 409 if one with that email exists. Without a
     * `password`, they get a random one nobody is shown; without a `name`,
     * Auth0 uses their email. Unverified unless `emailVerified`, and
     * marked with `appMetadata` if given.
     */
    createUser({
      email,
      name,
      password = randomPassword(),
      emailVerified = false,
      appMetadata,
    }: NewUser) {
      return call<ManagementUser>("POST", "users", {
        connection: databaseConnection,
        email,
        ...(name === undefined ? {} : { name }),
        password,
        email_verified: emailVerified,
        verify_email: false,
        ...(appMetadata === undefined ? {} : { app_metadata: appMetadata }),
      });
    },

    /**
     * Merges `appMetadata` into a User's, by id, a null removing a key,
     * answering with the User; a 404 if there's none.
     */
    updateAppMetadata(id: string, appMetadata: Record<string, unknown>) {
      return call<ManagementUser>("PATCH", `users/${encodeURIComponent(id)}`, {
        app_metadata: appMetadata,
      });
    },

    /**
     * A link for the User to set their password, which also verifies their
     * email when used, valid for Auth0's default of five days.
     */
    async createPasswordTicket(userId: string) {
      const { ticket } = await call<{ ticket: string }>(
        "POST",
        "tickets/password-change",
        { user_id: userId, mark_email_as_verified: true },
      );
      return ticket;
    },

    /**
     * Blocks or unblocks a User, by id, answering with the User; a 404 if
     * there's none. A block takes effect at their next sign-in.
     */
    setBlocked(id: string, blocked: boolean) {
      return call<ManagementUser>("PATCH", `users/${encodeURIComponent(id)}`, {
        blocked,
      });
    },
  };
}

export type ManagementClient = ReturnType<typeof managementClient>;

/** A refusal's {@link ManagementError}, from Auth0's error body if any. */
export async function refusal(response: Response) {
  const body = (await response.json().catch(() => ({}))) as {
    message?: string;
    error_description?: string;
    errorCode?: string;
  };
  return new ManagementError(
    response.status,
    body.message ?? body.error_description ?? response.statusText,
    body.errorCode,
  );
}
