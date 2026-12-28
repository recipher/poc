/**
 * Our own email domains on this stage, which the members of an Operations
 * team (ADR 0109) or an Internal payroll provider (ADR 0110) must be at: `OWN_EMAIL_DOMAINS`, comma-separated, from
 * `infra/own-domains.ts`. None if it isn't set, so nobody can be added.
 */
export function ownDomains(): string[] {
  return (process.env.OWN_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
}
