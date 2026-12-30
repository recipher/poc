import { test as base, type Page } from "@playwright/test";

import { stubUrl, type UserName } from "./config.ts";

export { expect } from "@playwright/test";

/**
 * Playwright's `test`, signed in at the stub as `alice`, an Administrator,
 * by default; `test.use({ user: "bob" })` signs in as Bob, who isn't one.
 * Each test's browser context gets its own stub session, and Entities then
 * signs in through the real redirects, with no form.
 */
export const test = base.extend<{ user: UserName }>({
  user: ["alice", { option: true }],
  context: async ({ context, user }, use) => {
    const response = await context.request.post(`${stubUrl}/__test/session`, {
      data: { user },
    });
    if (!response.ok()) {
      throw new Error(`Couldn't sign in at the stub: ${response.status()}`);
    }
    await use(context);
  },
});

/**
 * Opens `url` and waits for the page to hydrate: until then a click on a
 * Radix trigger does nothing, and under load the dev server can take a
 * while to serve the page's modules.
 */
export async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

/** How many pixels the page scrolls sideways. */
export async function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}
