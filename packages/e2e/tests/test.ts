import { test as base, type BrowserContext } from "@playwright/test";

import { stubUrl, type UserName, users } from "../stub/config.ts";

export { expect } from "@playwright/test";

/** A User the stub knows: `alice` or `bob`. */
export function user(name: UserName) {
  return users[name];
}

/**
 * Playwright's `test`, signed in at the stub as `alice` by default.
 * `test.use({ user: "bob" })` signs in as Bob instead, and
 * `test.use({ user: null })` leaves the test signed out.
 *
 * It signs the test's browser context in at the stub, which gives the
 * context its own stub session, so parallel tests can't interfere. Each
 * package then signs in through the real redirects, with no form.
 *
 * `test.use({ requireConsent: true })` makes each package's silent sign-in
 * fail with `consent_required` until it has signed in at the top level.
 */
export const test = base.extend<{
  user: UserName | null;
  requireConsent: boolean;
}>({
  user: ["alice", { option: true }],
  requireConsent: [false, { option: true }],
  context: async ({ context, user, requireConsent }, use) => {
    if (user) await signInAtStub(context, user, { requireConsent });
    await use(context);
  },
});

/**
 * Starts a new stub session for `context`, as `user`: the packages keep
 * their own Sessions, but the stub forgets which clients have signed in.
 */
export async function signInAtStub(
  context: BrowserContext,
  user: UserName,
  { requireConsent = false } = {},
) {
  const response = await context.request.post(`${stubUrl}/__test/session`, {
    data: { user, requireConsent },
  });
  if (!response.ok()) {
    throw new Error(`Couldn't sign in at the stub: ${response.status()}`);
  }
}
