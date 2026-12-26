/**
 * Home's credential (ADR 0107): how Home's server proves the signed-in User
 * to one App, for a read no browser makes. It's the Shell's (`./credential`,
 * ADR 0091) with an issuer and key pair of its own, and carries Home's own
 * Auth0 ID token. An App checks it apart from the Shell's, and only where
 * Home reads: its tool endpoints refuse it.
 *
 * Nothing here logs: a credential, or the ID token in it, never reaches a
 * log.
 */
import { type AssertionKind, signAssertion } from "./assertion.ts";
import {
  type CredentialCheck,
  notConfiguredCheck,
  parsePublicKeys,
  type SessionChecks,
  sessionCredentialCheck,
} from "./credential.ts";

/** Home's assertion, on every stage: the stage is in its audience. */
const homeAssertion: AssertionKind = {
  issuer: "home",
  tokenClaim: "id_token",
};

/**
 * What an App checks Home's credential by, as the `HomeCredential` link has
 * it: the public halves of Home's signing key (a JSON list of SPKI PEMs) and
 * the Auth0 client its ID token must be issued to. An External App's link is
 * rebuilt with each empty until the platform publishes them.
 */
export type HomeCredentialLink = { publicKeys: string; clientId: string };

/**
 * A credential for `app` on `stage`, for Home to sign: a one-minute
 * assertion signed with its `privateKey` (PKCS8, PEM, the
 * `HomeCredentialSigner` link's), carrying `idToken`, Home's own for the
 * Session.
 */
export async function signHomeCredential({
  idToken,
  ...addressed
}: {
  privateKey: string;
  stage: string;
  app: string;
  idToken: string;
  now?: Date;
}): Promise<string> {
  return signAssertion(homeAssertion, { ...addressed, token: idToken });
}

/**
 * The check an App makes of Home's credential: the Shell's
 * (`credentialCheck`), step for step, by Home's keys, issuer and client.
 * Without every part of `link` it refuses every credential.
 */
export function homeCredentialCheck({
  link,
  ...checks
}: SessionChecks & { link: HomeCredentialLink | undefined }): CredentialCheck {
  const publicKeys = link && parsePublicKeys(link.publicKeys);
  if (!publicKeys || !link.clientId) return notConfiguredCheck;
  return sessionCredentialCheck({
    ...checks,
    assertion: homeAssertion,
    publicKeys,
    clientId: link.clientId,
  });
}
