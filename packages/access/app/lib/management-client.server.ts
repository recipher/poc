/**
 * Auth0's Management API, as Access's own machine-to-machine client (ADR
 * 0008), over plain `fetch`: a client-credentials token, kept until shortly
 * before it expires, and the calls Access makes with it. Only Access's route
 * handlers use it, so only on the server.
 */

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
 * A call the Management API refused: its status, and Auth0's message and
 * `errorCode` from the body, when it had them.
 */
export class ManagementError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errorCode?: string,
  ) {
    super(message);
    this.name = "ManagementError";
  }
}

/** Users to a page of a search, as Access shows them. */
export const usersPerPage = 20;

/**
 * How far into a search the Management API lets a client page: the first
 * 1000 Users, and a 400 past them.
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

/** The tenant's default database connection, where invited Users go. */
const databaseConnection = "Username-Password-Authentication";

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

  async function accessToken() {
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
   * with the response's JSON.
   */
  async function call<T>(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(`${base}/api/v2/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      // A token revoked or rotated early: forget it, so the next call gets
      // another.
      if (response.status === 401) token = undefined;
      throw await refusal(response);
    }
    return (await response.json()) as T;
  }

  return {
    /**
     * A page (zero-based) of Users whose name or email matches `search`,
     * or of everyone without one, latest sign-in first, {@link usersPerPage}
     * to a page.
     */
    searchUsers({ search, page }: { search: string; page: number }) {
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(usersPerPage),
        include_totals: "true",
        search_engine: "v3",
        sort: "last_login:-1",
      });
      const q = searchQuery(search);
      if (q) params.set("q", q);
      return call<ManagementUserPage>("GET", `users?${params}`);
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
     * A new User in the default database connection, with no roles and no
     * email sent; a 409 if one with that email exists. Without a
     * `password`, they get a random one nobody is shown; without a `name`,
     * Auth0 uses their email. Unverified unless `emailVerified`.
     */
    createUser({
      email,
      name,
      password = randomPassword(),
      emailVerified = false,
    }: {
      email: string;
      name?: string;
      password?: string;
      emailVerified?: boolean;
    }) {
      return call<ManagementUser>("POST", "users", {
        connection: databaseConnection,
        email,
        ...(name === undefined ? {} : { name }),
        password,
        email_verified: emailVerified,
        verify_email: false,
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
     * Asks Auth0 to send the User with `email`, in the default database
     * connection, its Change Password email, through the Authentication API
     * (`/dbconnections/change_password`), as "Forgot password" does.
     * `clientId` is a client enabled on that connection, such as the
     * Shell's. Auth0 answers the same whether or not the email has a User.
     */
    async sendPasswordEmail(email: string, clientId: string) {
      const response = await fetch(`${base}/dbconnections/change_password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          email,
          connection: databaseConnection,
        }),
      });
      if (!response.ok) throw await refusal(response);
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
async function refusal(response: Response) {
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
