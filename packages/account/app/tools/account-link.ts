import { shellPath } from "@poc/frame/shell";

/** This App's slug in the Shell. */
const slug = "account";

/**
 * The link a Tool gives for the Account with `id`: its page's Shell path.
 * Only for an Account the User may view, as whoever may view one may open
 * it.
 */
export const accountLink = (id: string) =>
  shellPath(slug, { path: `/accounts/${id}`, search: "", hash: "" });
