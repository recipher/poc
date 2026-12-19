import type { Viewable } from "@poc/fga";

/**
 * The `note` that says what a result covers, by whose it is: `all`, for
 * a User who sees every Account's records, an Administrator, or
 * `visible`, for one who sees only some, so a count of what they see never
 * passes for a count of them all.
 */
export const coverage =
  (notes: { all: string; visible: string }) => (viewable: Viewable) =>
    viewable === "all" ? notes.all : notes.visible;
