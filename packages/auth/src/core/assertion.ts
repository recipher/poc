/**
 * The assertion that addresses a credential to one App on one stage for one
 * minute, whoever signs it: the Shell (ADR 0091) or the gateway (ADR 0101).
 * Each has an issuer, a key pair and a claim of its own for the Auth0 token
 * it carries, and an assertion says nothing itself about the User.
 */
import { errors, importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";

import { credentialSeconds } from "./lifetimes.ts";

/** The assertion's signature: the deploy's key pairs are ECDSA on P-256. */
const algorithm = "ES256";

/** How far two servers' clocks may disagree, in seconds. */
export const clockToleranceSeconds = 5;

/** The App on the stage an assertion is addressed to, as its audience. */
function audience(stage: string, app: string) {
  return `poc:${stage}:${app}`;
}

/** Who signs an assertion: its issuer, and the claim its Auth0 token is in. */
export type AssertionKind = { issuer: string; tokenClaim: string };

const privateKeys = new Map<string, ReturnType<typeof importPKCS8>>();

/**
 * Signs an assertion for `app` on `stage` with `privateKey` (PKCS8, PEM),
 * carrying `token`.
 */
export async function signAssertion(
  { issuer, tokenClaim }: AssertionKind,
  {
    privateKey,
    stage,
    app,
    token,
    now = new Date(),
  }: {
    privateKey: string;
    stage: string;
    app: string;
    token: string;
    now?: Date;
  },
): Promise<string> {
  // Imported once per process: one is signed for every tool call.
  let key = privateKeys.get(privateKey);
  if (!key) {
    key = importPKCS8(privateKey, algorithm);
    privateKeys.set(privateKey, key);
  }
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ [tokenClaim]: token })
    .setProtectedHeader({ alg: algorithm })
    .setIssuer(issuer)
    .setAudience(audience(stage, app))
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + credentialSeconds)
    .sign(await key);
}

/**
 * Reads the Auth0 token out of an assertion for `app` on `stage`: undefined
 * unless one of `publicKeys` (SPKI PEMs) signed it, as its issuer, within
 * its minute.
 */
export function assertionReader(
  { issuer, tokenClaim }: AssertionKind,
  {
    publicKeys,
    stage,
    app,
  }: { publicKeys: string[]; stage: string; app: string },
): (assertion: string, currentDate: Date) => Promise<string | undefined> {
  const keys = publicKeys.map((key) => importSPKI(key, algorithm));
  return async (assertion, currentDate) => {
    for (const key of keys) {
      try {
        const { payload } = await jwtVerify(assertion, await key, {
          algorithms: [algorithm],
          issuer,
          audience: audience(stage, app),
          currentDate,
          clockTolerance: clockToleranceSeconds,
          // The minute is the App's to hold, whatever the assertion claims.
          maxTokenAge: credentialSeconds,
          requiredClaims: ["exp"],
        });
        const token = payload[tokenClaim];
        return typeof token === "string" ? token : undefined;
      } catch {
        // Not this key's, or not a good assertion: the next key may say.
      }
    }
    return undefined;
  };
}

/**
 * Whether `error` is jose's for a token that doesn't verify, not for keys it
 * couldn't fetch.
 */
export function isInvalid(error: unknown) {
  return (
    error instanceof errors.JOSEError &&
    !(error instanceof errors.JWKSTimeout) &&
    error.code !== "ERR_JOSE_GENERIC"
  );
}
