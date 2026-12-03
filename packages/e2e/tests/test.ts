import { test as base } from "@playwright/test";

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
 */
export const test = base.extend<{ user: UserName | null }>({
  user: ["alice", { option: true }],
  context: async ({ context, user }, use) => {
    if (user) {
      const response = await context.request.post(`${stubUrl}/__test/session`, {
        data: { user },
      });
      if (!response.ok()) {
        throw new Error(`Couldn't sign in at the stub: ${response.status()}`);
      }
    }
    await use(context);
  },
});
