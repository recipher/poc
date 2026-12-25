/**
 * The credential (ADR 0091): how the Shell's server proves the signed-in
 * User to one App, for a call no browser makes. The Shell signs a one-minute
 * assertion addressed to one App on one stage, carrying its own Auth0 ID
 * token; the App's check takes the User and `sid` from the ID token alone,
 * so Auth0 names the User and the Shell only addresses the call. The MCP
 * gateway's is in `./gateway-credential`, and Home's in `./home-credential`.
 *
 * Nothing here logs: a credential, or the ID token in it, never reaches a
 * log.
 */
import {
  compactVerify,
  createRemoteJWKSet,
  customFetch as joseFetch,
  decodeJwt,
} from "jose";

import {
  type AssertionKind,
  assertionReader,
  clockToleranceSeconds,
  isInvalid,
  signAssertion,
} from "./assertion.ts";
import type { ImpersonationRecord } from "./impersonation";
import { replySeconds, sessionCookieSeconds } from "./lifetimes.ts";
import type { SignOutRecord } from "./sign-out-record";
import type { User } from "./user";

/** The Shell's assertion, on every stage: the stage is in its audience. */
const shellAssertion: AssertionKind = {
  issuer: "poc:shell",
  tokenClaim: "id_token",
};

/**
 * A credential for `app` on `stage`: a one-minute assertion signed with the
 * Shell's `privateKey` (PKCS8, PEM), carrying `idToken`, the Shell's own
 * for the Session. It says nothing itself about the User.
 */
export async function signCredential({
  privateKey,
  stage,
  app,
  idToken,
  now,
}: {
  privateKey: string;
  stage: string;
  app: string;
  idToken: string;
  now?: Date;
}): Promise<string> {
  return signAssertion(shellAssertion, {
    privateKey,
    stage,
    app,
    token: idToken,
    now,
  });
}

/**
 * A signing key's public halves, from the `Credential` or
 * `GatewayCredential` link's `publicKeys`: a JSON list of SPKI PEMs, so a
 * key rotates by publishing the next one beside it. Undefined when it isn't
 * such a list.
 */
export function parsePublicKeys(publicKeys: string): string[] | undefined {
  try {
    const keys: unknown = JSON.parse(publicKeys);
    return Array.isArray(keys) &&
      keys.length > 0 &&
      keys.every((key) => typeof key === "string")
      ? (keys as string[])
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Why a credential was refused. None says anything of the credential itself.
 *
 * - `not-configured`: the App has no stage or sign-in, or lacks what it
 *   checks that kind of credential by, as for the gateway's on a stage
 *   without one.
 * - `assertion`: not signed by the key of the Shell, gateway or Home,
 *   whichever it should be from, not addressed to this App on this stage,
 *   expired, or malformed.
 * - `id-token`: not signed by Auth0, not this tenant's, not issued to the
 *   signer's own client, the Shell's or Home's, or without a `sid`.
 * - `access-token`: the gateway's (ADR 0101) carries a token not signed by
 *   Auth0, not this tenant's, not meant for the tool endpoints, not issued
 *   to the gateway's client, expired, or without the User's email.
 * - `session-over`: the ID token is older than a Session may be.
 * - `signed-out`: the Session has been signed out.
 * - `unavailable`: the sign-out record, the Impersonation record or Auth0's
 *   keys couldn't be read, so nothing vouches for the Session.
 */
export type CredentialRefusal =
  | "not-configured"
  | "assertion"
  | "id-token"
  | "access-token"
  | "session-over"
  | "signed-out"
  | "unavailable";

/**
 * What a credential's check found: the User to act as (the Impersonated
 * User, during an Impersonation, with the Impersonator beside them) and the
 * Session's `sid`, as a page's request gives an App, or why it was refused.
 * The gateway's credential comes from no Session, so has no `sid` and never
 * an Impersonator, and its own check marks it with `from` (ADR 0101).
 */
export type CheckedCredential =
  | {
      kind: "user";
      sid?: string;
      user: User;
      impersonator?: User;
      from?: "gateway";
    }
  | { kind: "refused"; reason: CredentialRefusal };

/**
 * What the Shell, or Home, has for a call to an App: a credential, or why it
 * has none. `no-id-token` is a Session from before it kept ID tokens, which
 * gets one by signing in again; `not-configured` is one without its signing
 * key or stage.
 */
export type IssuedCredential =
  | { kind: "credential"; credential: string }
  | { kind: "unavailable"; reason: "no-id-token" | "not-configured" };

/** Checks a credential. Never rejects: what goes wrong is a refusal. */
export type CredentialCheck = (
  credential: string,
) => Promise<CheckedCredential>;

export function refused(reason: CredentialRefusal): CheckedCredential {
  return { kind: "refused", reason };
}

/** A check that refuses every credential: the App lacks what it needs. */
export const notConfiguredCheck: CredentialCheck = async () =>
  refused("not-configured");

/**
 * The check an App makes of the Shell's credential (ADR 0091), in order:
 *
 * 1. The assertion: signed by one of the Shell's `publicKeys` (SPKI PEMs),
 *    issued by the Shell, addressed to `app` on `stage`, and within its
 *    minute.
 * 2. The ID token it carries: signed by one of Auth0's keys, issued by this
 *    tenant to the Shell's client, with a `sid`, and no older than a Session
 *    may be: its hour, plus the two minutes a reply may last, whatever the
 *    token's own expiry says.
 * 3. The sign-out record, and the Impersonation record where Impersonation
 *    is on (`impersonations`), both by `sid`.
 *
 * Without `publicKeys` it refuses every credential.
 */
export function credentialCheck({
  publicKeys,
  auth0,
  ...checks
}: Omit<SessionChecks, "auth0Domain"> & {
  publicKeys: string[] | undefined;
  auth0: { domain: string; shellClientId: string };
}): CredentialCheck {
  if (!publicKeys || publicKeys.length === 0) return notConfiguredCheck;
  return sessionCredentialCheck({
    ...checks,
    assertion: shellAssertion,
    publicKeys,
    auth0Domain: auth0.domain,
    clientId: auth0.shellClientId,
  });
}

/** What the check of a Session's credential needs, whoever signs it. */
export type SessionChecks = {
  app: string;
  stage: string;
  auth0Domain: string;
  record: Pick<SignOutRecord, "hasEnded">;
  impersonations?: Pick<ImpersonationRecord, "read">;
  customFetch?: typeof fetch;
  now?: () => Date;
};

/**
 * The check behind {@link credentialCheck}, for either signer whose
 * credential carries its own ID token for a Session, the Shell or Home (ADR
 * 0107): the `assertion` it signs, by its `publicKeys`, and the `clientId`
 * its ID token must be issued to.
 */
export function sessionCredentialCheck({
  assertion,
  publicKeys,
  clientId,
  app,
  stage,
  auth0Domain,
  record,
  impersonations,
  customFetch,
  now = () => new Date(),
}: SessionChecks & {
  assertion: AssertionKind;
  publicKeys: string[];
  clientId: string;
}): CredentialCheck {
  const idTokenIn = assertionReader(assertion, { publicKeys, stage, app });
  const auth0Issuer = `https://${auth0Domain}/`;
  // Auth0's keys, fetched once and again when a token names one not held.
  const auth0Keys = createRemoteJWKSet(
    new URL(".well-known/jwks.json", auth0Issuer),
    customFetch && { [joseFetch]: customFetch },
  );

  return async (credential) => {
    const currentDate = now();
    const idToken = await idTokenIn(credential, currentDate);
    if (!idToken) return refused("assertion");

    // The signature alone: jose's own check of the claims holds the token
    // to its `exp`, which isn't what bounds a Session.
    try {
      await compactVerify(idToken, auth0Keys, { algorithms: ["RS256"] });
    } catch (error) {
      return refused(isInvalid(error) ? "id-token" : "unavailable");
    }
    const claims = decodeJwt(idToken);
    const audiences = [claims.aud ?? []].flat();
    const { sub, sid, iat } = claims;
    if (
      claims.iss !== auth0Issuer ||
      !audiences.includes(clientId) ||
      // With more than one audience, the client it was issued to is `azp`.
      (audiences.length > 1 && claims.azp !== clientId) ||
      typeof sub !== "string" ||
      !sub ||
      typeof sid !== "string" ||
      !sid ||
      typeof iat !== "number"
    ) {
      return refused("id-token");
    }
    const age = Math.floor(currentDate.getTime() / 1000) - iat;
    if (age < -clockToleranceSeconds) return refused("id-token");
    if (age > sessionCookieSeconds + replySeconds) {
      return refused("session-over");
    }

    const user: User = {
      id: sub,
      name: String(claims.name ?? claims.email ?? sub),
      email: String(claims.email ?? ""),
    };
    try {
      if (await record.hasEnded(sid)) return refused("signed-out");
      // Only once the Session is known not to have ended: an Impersonation
      // ends with its Session.
      const impersonated = await impersonations?.read(sid);
      return impersonated
        ? { kind: "user", sid, user: impersonated, impersonator: user }
        : { kind: "user", sid, user };
    } catch {
      return refused("unavailable");
    }
  };
}
