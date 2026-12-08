/**
 * Auth0's Management API, as Service's own machine-to-machine client,
 * `ServiceManagement` (on the model of Settings' `SettingsManagement`), over
 * plain `fetch`: a client-credentials token, kept until shortly before it
 * expires, and the calls Service makes with it. Its grant has only
 * `read:users`: Service looks Users up, and copies nothing about them
 * (ADR 0037). Only Service's data factory uses it, so only on the server.
 */

/** The `ServiceManagement` link: the tenant's canonical domain, and the client. */
export interface ManagementLink {
  domain: string;
  clientId: string;
  clientSecret: string;
}

/** A User as the Management API returns one: the fields Service reads. */
export interface ManagementUser {
  user_id: string;
  email?: string;
  name?: string;
}

/** A page of a User search, with the total. */
export interface ManagementUserPage {
  start: number;
  limit: number;
  length: number;
  total: number;
  users: ManagementUser[];
}

/** Lucene's special characters, escaped in a search's text. */
const luceneSpecial = /[+\-&|!(){}[\]^"~*?:\\/ ]/g;

/**
 * The Lucene query (`search_engine=v3`) for what an Administrator typed, as
 * Access builds it: Users whose name or email contains it, or, under three
 * characters (a leading wildcard needs three), starts with it. Undefined for
 * an empty search.
 */
export function searchQuery(text: string): string | undefined {
  const term = text.trim().replace(luceneSpecial, "\\$&");
  if (!term) return undefined;
  const pattern = text.trim().length < 3 ? `${term}*` : `*${term}*`;
  return `name:${pattern} OR email:${pattern}`;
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

  /** `GET /api/v2/<path>`, answering with the response's JSON. */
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
    /**
     * A page (zero-based) of Users whose name or email matches `search`,
     * latest sign-in first, `perPage` to a page.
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
      return get<ManagementUserPage>(`users?${params}`);
    },

    /** A User by id (their `sub`); a 404 if there's none. */
    getUser(id: string) {
      return get<ManagementUser>(`users/${encodeURIComponent(id)}`);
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
