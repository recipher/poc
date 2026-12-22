/**
 * The gateway's credential (ADR 0101): how the MCP gateway proves to one App
 * the User whose External agent is asking. It sits beside the Shell's
 * (`./credential`, ADR 0091) and is addressed the same way, with an issuer
 * and key pair of its own, and carries an Auth0 access token, swapped for
 * the Apps' tool endpoints, in place of an ID token. Auth0 names the User
 * and the gateway only addresses the call.
 *
 * Nothing here logs: a credential, or the token in it, never reaches a log.
 */
import {
  createRemoteJWKSet,
  customFetch as joseFetch,
  decodeJwt,
  jwtVerify,
  type JWTPayload,
} from "jose";

import {
  type AssertionKind,
  assertionReader,
  clockToleranceSeconds,
  isInvalid,
  signAssertion,
} from "./assertion.ts";
import {
  type CredentialCheck,
  notConfiguredCheck,
  parsePublicKeys,
  refused,
} from "./credential.ts";
import { emailClaim } from "./email-claim.ts";

/** The gateway's assertion, on every stage: the stage is in its audience. */
const gatewayAssertion: AssertionKind = {
  issuer: "poc:gateway",
  tokenClaim: "access_token",
};

/**
 * What an App checks the gateway's credential by, as the `GatewayCredential`
 * link has it: the public halves of the gateway's signing key (a JSON list
 * of SPKI PEMs), the identifier of the Auth0 API that stands for the Apps'
 * tool endpoints, and the gateway's own client id. An External App's link is
 * rebuilt with each empty on a stage without the gateway.
 */
export type GatewayCredentialLink = {
  publicKeys: string;
  audience: string;
  clientId: string;
};

/**
 * A credential for `app` on `stage`, for the gateway to sign: a one-minute
 * assertion signed with its `privateKey` (PKCS8, PEM, the
 * `GatewayCredentialSigner` link's), carrying `accessToken`, the one Auth0
 * swapped the External agent's for. Never the External agent's own.
 */
export async function signGatewayCredential({
  accessToken,
  ...addressed
}: {
  privateKey: string;
  stage: string;
  app: string;
  accessToken: string;
  now?: Date;
}): Promise<string> {
  return signAssertion(gatewayAssertion, { ...addressed, token: accessToken });
}

/**
 * Whether a credential says it's the gateway's, which only picks the check
 * to make of it: that check holds it to the gateway's key.
 */
export function saysGateway(credential: string): boolean {
  try {
    return decodeJwt(credential).iss === gatewayAssertion.issuer;
  } catch {
    return false;
  }
}

/**
 * The check an App makes of the gateway's credential (ADR 0101), in order:
 *
 * 1. The assertion: signed by one of the gateway's keys, issued by the
 *    gateway, addressed to `app` on `stage`, and within its minute.
 * 2. The access token it carries: signed by one of Auth0's keys, issued by
 *    this tenant to the gateway's client, meant for the tool endpoints,
 *    unexpired, and with the User's email, by which FGA knows them.
 *
 * It comes from no Session, so there's no `sid`, and neither the sign-out
 * nor the Impersonation record is read. The result says it's `from` the
 * gateway, by which `@poc/tools` lets it only read. Without every part of `link` it
 * refuses every credential.
 */
export function gatewayCredentialCheck({
  app,
  stage,
  link,
  auth0Domain,
  customFetch,
}: {
  app: string;
  stage: string;
  link: GatewayCredentialLink | undefined;
  auth0Domain: string;
  customFetch?: typeof fetch;
}): CredentialCheck {
  const publicKeys = link && parsePublicKeys(link.publicKeys);
  if (!publicKeys || !link.audience || !link.clientId) {
    return notConfiguredCheck;
  }
  const { audience, clientId } = link;
  const accessTokenIn = assertionReader(gatewayAssertion, {
    publicKeys,
    stage,
    app,
  });
  const issuer = `https://${auth0Domain}/`;
  // Auth0's keys, fetched once and again when a token names one not held.
  const auth0Keys = createRemoteJWKSet(
    new URL(".well-known/jwks.json", issuer),
    customFetch && { [joseFetch]: customFetch },
  );

  return async (credential) => {
    const currentDate = new Date();
    const accessToken = await accessTokenIn(credential, currentDate);
    if (!accessToken) return refused("assertion");

    let claims: JWTPayload;
    try {
      ({ payload: claims } = await jwtVerify(accessToken, auth0Keys, {
        algorithms: ["RS256"],
        issuer,
        audience,
        currentDate,
        clockTolerance: clockToleranceSeconds,
        requiredClaims: ["exp"],
      }));
    } catch (error) {
      return refused(isInvalid(error) ? "access-token" : "unavailable");
    }
    const { sub } = claims;
    const email = claims[emailClaim];
    // The client a token was issued to is `azp` in Auth0's own token
    // profile and `client_id` in RFC 9068's, which an API may choose.
    if (
      (claims.azp ?? claims.client_id) !== clientId ||
      !sub ||
      typeof email !== "string" ||
      !email
    ) {
      return refused("access-token");
    }
    // The token carries no name.
    return {
      kind: "user",
      from: "gateway",
      user: { id: sub, name: email, email },
    };
  };
}
