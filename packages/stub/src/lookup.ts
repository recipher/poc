// The stub's Impersonation lookup (ADR 0015): as much of Auth0's Management
// API as `@poc/auth`'s `managementUserLookup` reads, as the read-only
// `ImpersonationLookup` client: a client-credentials token, a User by email
// and their roles, in Auth0's shapes, over the stub's own Users.

import { randomBytes } from "node:crypto";

/** The `ImpersonationLookup` client's credentials at the stub. */
export interface LookupClient {
  clientId: string;
  clientSecret: string;
}

export interface LookupRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  /** Whether the body is JSON. */
  json: boolean;
  /** The `Authorization` header. */
  authorization: string | undefined;
  /** The request's JSON body, parsed. */
  body: () => Promise<unknown>;
}

export interface LookupResponse {
  status: number;
  body: unknown;
}

/** The access tokens the stub has issued to the lookup's client. */
export type LookupTokens = Set<string>;

export function lookupTokens(): LookupTokens {
  return new Set();
}

interface Lookup {
  /** The stub's URL: the token's audience is its `/api/v2/`. */
  url: string;
  client: LookupClient;
  users: Record<
    string,
    { name: string; email: string; roles: readonly string[] }
  >;
  isBlocked: (id: string) => boolean;
  tokens: LookupTokens;
}

/**
 * Answers the lookup's client's token and its reads, or returns undefined
 * for any other request, a token for another client or a read with another
 * client's token included, so a suite's own fake Management API can answer
 * those.
 */
export async function lookup(
  { url, client, users, isBlocked, tokens }: Lookup,
  request: LookupRequest,
): Promise<LookupResponse | undefined> {
  const { method, path } = request;

  if (method === "POST" && path === "/oauth/token" && request.json) {
    const body = (await request.body()) as Record<string, unknown>;
    if (
      body.grant_type !== "client_credentials" ||
      body.client_id !== client.clientId
    ) {
      return undefined;
    }
    if (body.client_secret !== client.clientSecret) {
      return {
        status: 401,
        body: { error: "access_denied", error_description: "Unauthorized" },
      };
    }
    if (body.audience !== `${url}/api/v2/`) {
      return {
        status: 403,
        body: {
          error: "access_denied",
          error_description: `Service not found: ${String(body.audience)}`,
        },
      };
    }
    const accessToken = randomBytes(24).toString("base64url");
    tokens.add(accessToken);
    return {
      status: 200,
      body: {
        access_token: accessToken,
        expires_in: 86400,
        scope: "read:users read:roles",
        token_type: "Bearer",
      },
    };
  }

  if (method !== "GET" || !path.startsWith("/api/v2/")) return undefined;
  const bearer = request.authorization?.replace(/^Bearer /, "");
  if (!bearer || !tokens.has(bearer)) return undefined;

  // `GET /api/v2/users-by-email?email=`: Auth0 matches it case-insensitively.
  if (path === "/api/v2/users-by-email") {
    const email = request.query.get("email")?.toLowerCase();
    return {
      status: 200,
      body: Object.entries(users)
        .filter(([, user]) => user.email.toLowerCase() === email)
        .map(([id, user]) => ({
          user_id: id,
          email: user.email,
          name: user.name,
          email_verified: true,
          ...(isBlocked(id) && { blocked: true }),
        })),
    };
  }

  // `GET /api/v2/users/:id/roles`.
  const roles = /^\/api\/v2\/users\/([^/]+)\/roles$/.exec(path);
  if (roles) {
    const id = decodeURIComponent(roles[1]);
    if (!Object.hasOwn(users, id)) {
      return {
        status: 404,
        body: {
          statusCode: 404,
          error: "Not Found",
          message: "The user does not exist.",
          errorCode: "inexistent_user",
        },
      };
    }
    return {
      status: 200,
      body: users[id].roles.map((name) => ({
        id: `rol_${name}`,
        name,
        description: name,
      })),
    };
  }

  return undefined;
}
