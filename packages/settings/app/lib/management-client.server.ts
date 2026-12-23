/**
 * Auth0's Management API, as Settings' own machine-to-machine client,
 * `SettingsManagement` (on the model of Access's `AccessManagement`, ADR
 * 0008), over plain `fetch`: a client-credentials token, kept until shortly
 * before it expires, and the calls Settings makes with it. Its grant has
 * only `read:users` and `update:users`, and `@poc/gateway`'s
 * `connectionScopes` on a stage with the gateway. Only Settings' data factory uses it,
 * so only on the server.
 */

/** The `SettingsManagement` link: the tenant's canonical domain, and the client. */
export interface ManagementLink {
  domain: string;
  clientId: string;
  clientSecret: string;
}

/** A User as the Management API returns one: the fields Settings reads. */
export interface ManagementUser {
  user_id: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  /** How often they've signed in: absent, as in Auth0, until they first do. */
  logins_count?: number;
  /** When they last signed in: absent until they first do. */
  last_login?: string;
}

/**
 * What Settings changes of a User: see `updateUser`. An Email change sets
 * `email` with `email_verified: true` and `verify_email: false`, so Auth0
 * sends no verification email: the User has already confirmed it.
 */
export interface UserUpdate {
  name?: string;
  email?: string;
  email_verified?: boolean;
  verify_email?: boolean;
}

/**
 * A call the Management API refused: its status, and Auth0's message and
 * `errorCode` from the body, when it had them.
 */
export class ManagementError extends Error {
  readonly status: number;
  readonly errorCode?: string;

  constructor(status: number, message: string, errorCode?: string) {
    super(message);
    this.name = "ManagementError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

/** Renew the token this long before Auth0 says it expires. */
const tokenMargin = 60_000;

/**
 * A client for the Management API at `link.domain`. Each method throws a
 * {@link ManagementError} for a refusal.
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
    method: "GET" | "PATCH" | "DELETE",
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
    /** Any other call, for the User's Connections (`@poc/gateway`). */
    call: (method: "GET" | "DELETE", path: string, signal?: AbortSignal) =>
      call<unknown>(method, path, undefined, signal),

    /**
     * Changes a User's `fields`, by id, answering with the User; a 404 if
     * there's none.
     */
    updateUser(id: string, fields: UserUpdate) {
      return call<ManagementUser>(
        "PATCH",
        `users/${encodeURIComponent(id)}`,
        fields,
      );
    },

    /**
     * The Users with `email`, in any connection: none if nobody has it.
     * Auth0 matches it as it keeps it, lowercased, so pass it lowercased.
     */
    findUsersByEmail(email: string) {
      const params = new URLSearchParams({ email });
      return call<ManagementUser[]>("GET", `users-by-email?${params}`);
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
