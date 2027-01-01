import { expect, test as base, type Page } from "@playwright/test";

import { stubUrl, type UserName } from "./config.ts";

export { expect };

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

/** The links of the rows of the list named `label`. */
export const rowsIn = (page: Page, label: string) =>
  page
    .getByRole("region", { name: label })
    .locator("[data-row]")
    .getByRole("link");

/** For rows by their titles, whatever follows them. */
export const startingWith = (titles: readonly string[]) =>
  titles.map(
    (title) => new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  );

/** Opens the panel of a list's filters, whose controls are then on the page. */
export const openFilters = (page: Page) =>
  page.getByRole("button", { name: /^Filter/ }).click();

/**
 * Turns on a list's Show Archived, in its filters' panel, as a record's page
 * can have a Show Archived of its own.
 */
export async function showArchived(page: Page) {
  await openFilters(page);
  const panel = page.getByRole("dialog");
  await panel.getByRole("switch", { name: "Show Archived" }).click();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
}

/** How many pixels the page scrolls sideways. */
export async function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}
