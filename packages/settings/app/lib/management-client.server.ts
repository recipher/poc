/**
 * Auth0 Management API client for `SettingsManagement` (ADR 0008): granted
 * `read:users`, `update:users`, and `@poc/gateway`'s `connectionScopes` on
 * gateway stages.
 */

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
  logins_count?: number;
  last_login?: string;
}

export interface UserUpdate {
  name?: string;
  email?: string;
  email_verified?: boolean;
  verify_email?: boolean;
}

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

/** Renew the token this long (ms) before Auth0 says it expires. */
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
    call: (method: "GET" | "DELETE", path: string, signal?: AbortSignal) =>
      call<unknown>(method, path, undefined, signal),

    updateUser(id: string, fields: UserUpdate) {
      return call<ManagementUser>(
        "PATCH",
        `users/${encodeURIComponent(id)}`,
        fields,
      );
    },

    /** Auth0 matches against its stored lowercase email, so pass `email` lowercased. */
    findUsersByEmail(email: string) {
      const params = new URLSearchParams({ email });
      return call<ManagementUser[]>("GET", `users-by-email?${params}`);
    },
  };
}

export type ManagementClient = ReturnType<typeof managementClient>;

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
