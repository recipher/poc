/**
 * What the User's told when something failed. The API's own reason may be
 * Auth0's, so it stays in the logs (`docs/design-system.md`).
 */
export const couldnt = (doing: string) =>
  `Couldn’t ${doing}: something went wrong. Try again.`;
