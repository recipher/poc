/**
 * The credential (ADR 0091): how the Shell's server proves the signed-in
 * User to one App, for a call no browser makes. The Shell signs a one-minute
 * assertion addressed to one App on one stage, carrying its own Auth0 ID
 * token; the App's check takes the User and `sid` from the ID token alone,
 * so Auth0 names the User and the Shell only addresses the call.
 *
 * Nothing here logs: a credential, or the ID token in it, never reaches a
 * log.
 */
import {
  compactVerify,
  createRemoteJWKSet,
  customFetch as joseFetch,
  decodeJwt,
  errors,
  importPKCS8,
  importSPKI,
  jwtVerify,
  SignJWT,
} from "jose";

import type { ImpersonationRecord } from "./impersonation";
import {
  credentialSeconds,
  replySeconds,
  sessionCookieSeconds,
} from "./lifetimes";
import type { SignOutRecord } from "./sign-out-record";
import type { User } from "./user";

/** The assertion's signature: the deploy's key pair is ECDSA on P-256. */
const assertionAlgorithm = "ES256";

/** The assertion's issuer, on every stage: the stage is in its audience. */
const issuer = "poc:shell";

/** How far two servers' clocks may disagree, in seconds. */
const clockToleranceSeconds = 5;

/** The App on the stage an assertion is addressed to, as its audience. */
function audience(stage: string, app: string) {
  return `poc:${stage}:${app}`;
}

const privateKeys = new Map<string, ReturnType<typeof importPKCS8>>();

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
  now = new Date(),
}: {
  privateKey: string;
  stage: string;
  app: string;
  idToken: string;
  now?: Date;
}): Promise<string> {
  // Imported once per process: one is signed for every tool call.
  let key = privateKeys.get(privateKey);
  if (!key) {
    key = importPKCS8(privateKey, assertionAlgorithm);
    privateKeys.set(privateKey, key);
  }
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ id_token: idToken })
    .setProtectedHeader({ alg: assertionAlgorithm })
    .setIssuer(issuer)
    .setAudience(audience(stage, app))
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + credentialSeconds)
    .sign(await key);
}

/**
 * The signing key's public halves, from the `Credential` link's
 * `publicKeys`: a JSON list of SPKI PEMs, so a key rotates by publishing the
 * next one beside it. Undefined when it isn't such a list.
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
 * - `not-configured`: the App has no public key, stage or sign-in.
 * - `assertion`: not signed by the Shell's key, not addressed to this App on
 *   this stage, expired, or malformed.
 * - `id-token`: not signed by Auth0, not this tenant's, not issued to the
 *   Shell's client, or without a `sid`.
 * - `session-over`: the ID token is older than a Session may be.
 * - `signed-out`: the Session has been signed out.
 * - `unavailable`: the sign-out record, the Impersonation record or Auth0's
 *   keys couldn't be read, so nothing vouches for the Session.
 */
export type CredentialRefusal =
  | "not-configured"
  | "assertion"
  | "id-token"
  | "session-over"
  | "signed-out"
  | "unavailable";

/**
 * What a credential's check found: the User to act as (the Impersonated
 * User, during an Impersonation, with the Impersonator beside them) and the
 * Session's `sid`, as a page's request gives an App, or why it was refused.
 */
export type CheckedCredential =
  | { kind: "user"; sid: string; user: User; impersonator?: User }
  | { kind: "refused"; reason: CredentialRefusal };

/**
 * What the Shell has for a call to an App: a credential, or why it has
 * none. `no-id-token` is a Session from before the Shell kept ID tokens,
 * which gets one by signing in again; `not-configured` is a Shell without
 * its signing key or stage.
 */
export type IssuedCredential =
  | { kind: "credential"; credential: string }
  | { kind: "unavailable"; reason: "no-id-token" | "not-configured" };

/** Checks a credential. Never rejects: what goes wrong is a refusal. */
export type CredentialCheck = (
  credential: string,
) => Promise<CheckedCredential>;

function refused(reason: CredentialRefusal): CheckedCredential {
  return { kind: "refused", reason };
}

/** A check that refuses every credential: the App lacks what it needs. */
export const notConfiguredCheck: CredentialCheck = async () =>
  refused("not-configured");

/** Whether `error` is jose's for a token that doesn't verify. */
function isInvalid(error: unknown) {
  return (
    error instanceof errors.JOSEError &&
    !(error instanceof errors.JWKSTimeout) &&
    error.code !== "ERR_JOSE_GENERIC"
  );
}

/**
 * The check an App makes of a credential (ADR 0091), in order:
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
  app,
  stage,
  publicKeys,
  auth0,
  record,
  impersonations,
  customFetch,
  now = () => new Date(),
}: {
  app: string;
  stage: string;
  publicKeys: string[] | undefined;
  auth0: { domain: string; shellClientId: string };
  record: Pick<SignOutRecord, "hasEnded">;
  impersonations?: Pick<ImpersonationRecord, "read">;
  customFetch?: typeof fetch;
  now?: () => Date;
}): CredentialCheck {
  if (!publicKeys || publicKeys.length === 0) return notConfiguredCheck;

  const keys = publicKeys.map((key) => importSPKI(key, assertionAlgorithm));
  const auth0Issuer = `https://${auth0.domain}/`;
  // Auth0's keys, fetched once and again when a token names one not held.
  const auth0Keys = createRemoteJWKSet(
    new URL(".well-known/jwks.json", auth0Issuer),
    customFetch && { [joseFetch]: customFetch },
  );

  /** The ID token an assertion carries, if any of the keys signed it. */
  async function idTokenIn(credential: string, currentDate: Date) {
    for (const key of keys) {
      try {
        const { payload } = await jwtVerify(credential, await key, {
          algorithms: [assertionAlgorithm],
          issuer,
          audience: audience(stage, app),
          currentDate,
          clockTolerance: clockToleranceSeconds,
          // The minute is the App's to hold, whatever the assertion claims.
          maxTokenAge: credentialSeconds,
          requiredClaims: ["exp"],
        });
        const idToken = payload.id_token;
        return typeof idToken === "string" ? idToken : undefined;
      } catch {
        // Not this key's, or not a good assertion: the next key may say.
      }
    }
    return undefined;
  }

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
      !audiences.includes(auth0.shellClientId) ||
      // With more than one audience, the client it was issued to is `azp`.
      (audiences.length > 1 && claims.azp !== auth0.shellClientId) ||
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
