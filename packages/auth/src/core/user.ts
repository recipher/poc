/** The signed-in User, from this package's own ID token. */
export type User = { id: string; name: string; email: string };

/**
 * A User's id, name and email alone, from an object that may carry more:
 * the lookup's `blocked`, or the roles an Impersonation record from before
 * they went still holds.
 */
export function userOf({ id, name, email }: User): User {
  return { id, name, email };
}
