import { ApiError } from "./api";

/** Why Access itself refused, in its own words: only its 409s are for the User. */
export const refusalIn = (error: unknown) =>
  error instanceof ApiError && error.status === 409 ? error.message : undefined;

/**
 * What the User's told when something failed: why, if Access refused it. Any other
 * reason stays in the server's logs (`docs/design-system.md`).
 */
export function couldnt(doing: string, error: unknown) {
  const refusal = refusalIn(error);
  return refusal
    ? `Couldn’t ${doing}. ${refusal}`
    : `Couldn’t ${doing}: something went wrong. Try again.`;
}
