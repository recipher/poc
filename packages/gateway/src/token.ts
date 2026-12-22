import {
  createRemoteJWKSet,
  customFetch,
  errors,
  type JWTPayload,
  jwtVerify,
} from "jose";

import { readScope } from "./contract.ts";

/** How far Auth0's clock and ours may disagree, in seconds. */
const clockToleranceSeconds = 5;

/**
 * Why a token was refused. None says anything of the token itself.
 *
 * - `missing`: the call carried no bearer token.
 * - `invalid`: not a token, or not signed by Auth0.
 * - `expired`: past its expiry.
 * - `claims`: another issuer's, for another audience, without an expiry, or
 *   naming no User.
 * - `scope`: without the permission to read.
 */
export type TokenRefusal =
  "missing" | "invalid" | "expired" | "claims" | "scope";

export type CheckedToken =
  | { kind: "good"; token: string; claims: JWTPayload & { sub: string } }
  | { kind: "refused"; reason: TokenRefusal }
  /** Auth0's keys couldn't be read, so nothing vouches for the token. */
  | { kind: "unavailable" };

/** Checks a call's `Authorization` header. Never rejects. */
export type TokenCheck = (
  authorization: string | null,
) => Promise<CheckedToken>;

function refusalOf(error: unknown): CheckedToken {
  if (error instanceof errors.JWTExpired) {
    return { kind: "refused", reason: "expired" };
  }
  if (error instanceof errors.JWTClaimValidationFailed) {
    return { kind: "refused", reason: "claims" };
  }
  // jose's own for a fetch of the keys that timed out or wasn't a 200; what
  // `fetch` throws isn't jose's at all.
  if (
    !(error instanceof errors.JOSEError) ||
    error instanceof errors.JWKSTimeout ||
    error.code === "ERR_JOSE_GENERIC"
  ) {
    return { kind: "unavailable" };
  }
  return { kind: "refused", reason: "invalid" };
}

/**
 * The check of an External agent's token (ADR 0101): signed by one of
 * Auth0's keys, from `issuer`, meant for the gateway at `resource`,
 * unexpired, naming a User and with the permission to read.
 */
export function tokenCheck({
  resource,
  issuer,
  fetch,
}: {
  resource: string;
  issuer: string;
  fetch?: typeof globalThis.fetch;
}): TokenCheck {
  // Fetched once, and again when a token names a key not held.
  const keys = createRemoteJWKSet(
    new URL(".well-known/jwks.json", issuer),
    fetch && { [customFetch]: fetch },
  );

  return async (authorization) => {
    const token = /^Bearer +(\S+)$/i.exec(authorization ?? "")?.[1];
    if (!token) return { kind: "refused", reason: "missing" };

    let claims: JWTPayload;
    try {
      ({ payload: claims } = await jwtVerify(token, keys, {
        algorithms: ["RS256"],
        issuer,
        audience: resource,
        clockTolerance: clockToleranceSeconds,
        requiredClaims: ["exp", "sub"],
      }));
    } catch (error) {
      return refusalOf(error);
    }
    const { sub, scope } = claims;
    if (!sub) return { kind: "refused", reason: "claims" };
    if (typeof scope !== "string" || !scope.split(" ").includes(readScope)) {
      return { kind: "refused", reason: "scope" };
    }
    return { kind: "good", token, claims: { ...claims, sub } };
  };
}
