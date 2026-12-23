import {
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { stubUrl, type UserName } from "./config.ts";

export { expect } from "@playwright/test";

/** Signs `context` in at the stub as `user`, with a stub session of its own. */
async function signIn(context: BrowserContext, user: UserName) {
  const response = await context.request.post(`${stubUrl}/__test/session`, {
    data: { user },
  });
  if (!response.ok()) {
    throw new Error(`Couldn't sign in at the stub: ${response.status()}`);
  }
}

/**
 * Playwright's `test`, signed in at the stub as `alice`, an Administrator,
 * by default; `test.use({ user: "will" })` signs in as Will, a Worker.
 * Each test's browser context gets its own stub session, and Track then
 * signs in through the real redirects, with no form.
 */
export const test = base.extend<{ user: UserName }>({
  user: ["alice", { option: true }],
  context: async ({ context, user }, use) => {
    await signIn(context, user);
    await use(context);
  },
});

/**
 * A page in a browser context of its own, signed in as `user`, beside the
 * test's: a second session acting while the first watches. The test closes
 * the context.
 */
export async function pageAs(browser: Browser, user: UserName) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await signIn(context, user);
  return { context, page: await context.newPage() };
}

/**
 * Opens `url` and waits for the page to hydrate: until then a click on a
 * Radix trigger does nothing, and under load the dev server can take a
 * while to serve the page's modules.
 */
export async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}
