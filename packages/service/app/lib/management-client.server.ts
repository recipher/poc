/**
 * Auth0 Management API client for `ServiceManagement` (`read:users` only:
 * Service copies nothing about Users, ADR 0037).
 */

export interface ManagementLink {
  domain: string;
  clientId: string;
  clientSecret: string;
}

export interface ManagementUser {
  user_id: string;
  email?: string;
  name?: string;
}

export interface ManagementUserPage {
  start: number;
  limit: number;
  length: number;
  total: number;
  users: ManagementUser[];
}

const luceneSpecial = /[+\-&|!(){}[\]^"~*?:\\/ ]/g;

/** Auth0 `search_engine=v3` requires at least three characters for a leading wildcard. */
export function searchQuery(text: string): string | undefined {
  const term = text.trim().replace(luceneSpecial, "\\$&");
  if (!term) return undefined;
  const pattern = text.trim().length < 3 ? `${term}*` : `*${term}*`;
  return `name:${pattern} OR email:${pattern}`;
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

  async function get<T>(path: string): Promise<T> {
    const response = await fetch(`${base}/api/v2/${path}`, {
      headers: { Authorization: `Bearer ${await accessToken()}` },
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
    /** `page` is zero-based. */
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
      return get<ManagementUserPage>(`users?${params}`);
    },

    getUser(id: string) {
      return get<ManagementUser>(`users/${encodeURIComponent(id)}`);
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
