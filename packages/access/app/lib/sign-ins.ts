/**
 * What Access's `/api/users/<id>/sign-ins` answers, and the Sign-ins tab
 * reads: a User's Sign-ins as Access shows them, in the browser's terms
 * rather than Auth0's logs'.
 */

/** One attempt by a User to start a Session, whether it worked or not. */
export interface SignIn {
  /** When it happened: an ISO date. */
  at: string;
  succeeded: boolean;
  /** Auth0's description of why it failed; null if it succeeded. */
  reason: string | null;
}

/**
 * A page (one-based) of a User's Sign-ins, newest first, and how many pages
 * there are: `GET /api/users/<id>/sign-ins?page=<n>`.
 */
export interface SignInPage {
  signIns: SignIn[];
  page: number;
  pages: number;
}

/** How many Sign-ins a page of the tab holds. */
export const signInPageSize = 10;
