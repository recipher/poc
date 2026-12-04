/**
 * The signed-in User, from this package's own ID token: with the names of
 * their Auth0 roles (none without the roles claim), as of this package's
 * last sign-in.
 */
export type User = { id: string; name: string; email: string; roles: string[] };

/**
 * The ID token claim with the names of the User's Auth0 roles, added for
 * every client by the post-login Action `infra/auth.ts` declares (ADR 0004).
 * Namespaced, since Auth0 restricts a bare `roles`. Repeated in
 * `infra/auth.ts` and the e2e stub's `config.ts`.
 */
export const rolesClaim = "https://poc.testglobal.net/roles";

/** The roles in a set of ID token claims: none unless it's a list of names. */
export function rolesIn(claims: Record<string, unknown>): string[] {
  const roles = claims[rolesClaim];
  return Array.isArray(roles)
    ? roles.filter((role): role is string => typeof role === "string")
    : [];
}
