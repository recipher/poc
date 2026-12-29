/**
 * What `@poc/auth`'s Impersonation (ADR 0015) and `@poc/chrome`'s Shell header
 * agree on: the routes the Shell header's dialog and forms reach, what the list
 * route answers, and the page's Impersonation the Shell header is given. Here, as
 * `userHeader` is, so that neither package depends on the other.
 */

export const impersonationRoutes = {
  list: "/auth/impersonation",
  start: "/auth/impersonation",
  switchBack: "/auth/impersonation/end",
} as const;

export type ImpersonationCandidate =
  | { email: string; name: string; choosable: true }
  | {
      email: string;
      choosable: false;
      reason: "not in the dev tenant" | "blocked";
    };

/**
 * A page's Impersonation, as `@poc/auth`'s middleware hands it on, for the
 * header: whether "Sign in as…" is `offered`, and the `impersonator` while
 * one is running, when the page's User is the Impersonated User.
 */
export type ImpersonationState = {
  offered: boolean;
  impersonator?: { id: string; name: string; email: string };
};
