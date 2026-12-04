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
 * Returns the session's `sid`, which every package's ID token will carry.
 */
export async function signInAtStub(
  context: BrowserContext,
  user: UserName,
  { requireConsent = false } = {},
): Promise<string> {
  const response = await context.request.post(`${stubUrl}/__test/session`, {
    data: { user, requireConsent },
  });
  if (!response.ok()) {
    throw new Error(`Couldn't sign in at the stub: ${response.status()}`);
  }
  const { sid } = await response.json();
  return sid;
}

/**
 * Leaves a sign-out half-finished: writes `sid` to the sign-out record,
 * through the stub's fake DynamoDB `PutItem` as `/auth/logout` does, but
 * leaves the stub's session alive, as if the tab closed on its way to Auth0.
 */
export async function abandonSignOut(context: BrowserContext, sid: string) {
  const response = await context.request.post(stubUrl, {
    headers: {
      "Content-Type": "application/x-amz-json-1.0",
      "X-Amz-Target": "DynamoDB_20120810.PutItem",
    },
    data: JSON.stringify({
      TableName: "poc-e2e-SignOutRecord",
      Item: { sid: { S: sid } },
    }),
  });
  if (!response.ok()) {
    throw new Error(`Couldn't write the sign-out record: ${response.status()}`);
  }
}

/**
 * Whether `sid` is in the sign-out record, read through the stub's fake
 * DynamoDB `GetItem` as each package's middleware reads it.
 */
export async function isSignedOut(
  context: BrowserContext,
  sid: string,
): Promise<boolean> {
  const response = await context.request.post(stubUrl, {
    headers: {
      "Content-Type": "application/x-amz-json-1.0",
      "X-Amz-Target": "DynamoDB_20120810.GetItem",
    },
    data: JSON.stringify({
      TableName: "poc-e2e-SignOutRecord",
      Key: { sid: { S: sid } },
    }),
  });
  if (!response.ok()) {
    throw new Error(`Couldn't read the sign-out record: ${response.status()}`);
  }
  const { Item } = await response.json();
  return Item !== undefined;
}
