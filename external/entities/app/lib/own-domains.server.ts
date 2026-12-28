/**
 * Our own email domains on this stage, which an Operations team's members
 * must be at (ADR 0109): `OWN_EMAIL_DOMAINS`, comma-separated, from
 * `infra/own-domains.ts`. None if it isn't set, so nobody can be added.
 */
export function ownDomains(): string[] {
  return (process.env.OWN_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
}
