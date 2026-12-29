/**
 * Auth0's Management API, as Access's own machine-to-machine client (ADR
 * 0008), over plain `fetch`: a client-credentials token, kept until shortly
 * before it expires, and the calls Access makes with it. Only Access's route
 * handlers use it, so only on the server.
 */

import { databaseConnection } from "@poc/auth/core/connection";
import { randomBytes } from "node:crypto";

export interface ManagementLink {
  domain: string;
  clientId: string;
  clientSecret: string;
}

export interface ManagementUser {
  user_id: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  blocked?: boolean;
  created_at?: string;
  last_login?: string;
  logins_count?: number;
  app_metadata?: Record<string, unknown>;
}

export interface NewUser {
  email: string;
  name?: string;
  password?: string;
  emailVerified?: boolean;
  appMetadata?: Record<string, unknown>;
}

export interface ManagementUserPage {
  start: number;
  limit: number;
  length: number;
  total: number;
  users: ManagementUser[];
}

export interface ManagementLog {
  log_id: string;
  date: string;
  type: string;
  /** The User's id: none on an attempt by a Blocked User. */
  user_id?: string;
  description?: string;
  /** The request: on an attempt by a Blocked User, the username typed. */
  details?: { body?: { username?: string } };
  client_name?: string;
  ip?: string;
  user_agent?: string;
  location_info?: { city_name?: string; country_name?: string };
}

export interface ManagementLogPage {
  start: number;
  limit: number;
  length: number;
  total: number;
  logs: ManagementLog[];
}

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

export function signInSucceeded(type: string) {
  return type === succeededSignInType;
}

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

function isUsersSignIn(log: ManagementLog, userId: string, email?: string) {
  if (log.user_id !== undefined) return log.user_id === userId;
  return (
    email !== undefined &&
    log.description === blockedDescription &&
    log.details?.body?.username?.toLowerCase() === email.toLowerCase()
  );
}

const logsPerPage = 100;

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

export { databaseConnection };

/**
 * A password nobody will know, until the invited User sets their own: 32
 * random bytes, with every character class a password policy might ask
 * for.
 */
function randomPassword() {
  return `${randomBytes(32).toString("base64url")}aA1!`;
}

/** ms before expiry to renew the token. */
const tokenMargin = 60_000;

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
    call: (method: "GET" | "DELETE", path: string, signal?: AbortSignal) =>
      call<unknown>(method, path, undefined, signal),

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
     * Reads matching log pages up to {@link searchLimit} to filter blocked-User
     * attempts client-side (see {@link signInsLogQuery}). Eventually consistent;
     * returns empty rather than 404 for unknown Users.
     */
    async searchSignIns({
      userId,
      email,
      page,
      perPage,
    }: {
      userId: string;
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

    setBlocked(id: string, blocked: boolean) {
      return call<ManagementUser>("PATCH", `users/${encodeURIComponent(id)}`, {
        blocked,
      });
    },
  };
}

export type ManagementClient = ReturnType<typeof managementClient>;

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
