// What the gateway, its Auth0 setup (`infra/`) and the stub agree on.
// `infra/` imports it, so it depends on nothing.

/** The one permission a User consents to: to read what they can see. */
export const readScope = "read:tools";

/**
 * How long an External agent may go on reading once its Connection has ended:
 * as long as an access token lasts (ADR 0102).
 */
export const stopsWithinMinutes = 10;

/**
 * The table of each User's calls in each minute, for the call limit, in the
 * shape `sst.aws.Dynamo` takes. A row expires by itself, by `ttl`.
 */
export const callsTable = {
  fields: { sub: "string", minute: "number" },
  primaryIndex: { hashKey: "sub", rangeKey: "minute" },
  ttl: "expiresAt",
} as const;

const metadataPath = "/.well-known/oauth-protected-resource";

/**
 * Where the gateway at `resource`, the address a User enters, publishes its
 * protected-resource metadata: the well-known path, then the address's own.
 */
export function metadataUrl(resource: string): string {
  const { origin, pathname } = new URL(resource);
  return `${origin}${metadataPath}${pathname === "/" ? "" : pathname}`;
}

/**
 * The `WWW-Authenticate` that tells an External agent where to sign the User
 * in and what to ask for. It says nothing of why a token was refused, as one
 * value has to do for every response: Lambda renames the header, so on a
 * stage CloudFront sets it (`infra/gateway.ts`).
 */
export function challenge(resource: string): string {
  return `Bearer resource_metadata="${metadataUrl(resource)}", scope="${readScope}"`;
}
