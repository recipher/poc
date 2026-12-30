import {
  expect,
  type Locator,
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { stubUrl, type UserName } from "./config.ts";

export { expect };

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
 * by default; `test.use({ user: "bob" })` signs in as Bob, who isn't one.
 * Each test's browser context gets its own stub session, and Time then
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
 * test's: a second User acting while the first watches. The test closes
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

/** How many pixels the page scrolls sideways. */
export async function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

/**
 * Types `time`, `HH:MM`, into a time picker's `field` and tabs on, which
 * applies it, as a person moving between fields does (Enter would apply
 * it too, but submit the form).
 */
export async function enterTime(field: Locator, time: string) {
  await field.fill(time);
  await field.press("Tab");
}

/**
 * Picks `iso` (`YYYY-MM-DD`) in the date picker labelled `label` in
 * `scope`: opens its calendar, chooses the year and month from its lists,
 * as the browser's own clock, not the suite's today, decides the month it
 * opens on, and clicks the day.
 */
export async function pickDate(
  page: Page,
  scope: Locator | Page,
  label: string,
  iso: string,
) {
  const [year, month] = iso.split("-").map(Number);
  const calendar = page.locator("[data-slot=calendar]");
  await scope.getByRole("button", { name: label, exact: true }).click();
  await calendar
    .getByRole("combobox", { name: "Choose the Year" })
    .selectOption(String(year));
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption(String(month! - 1));
  await calendar.locator(`[data-day="${iso}"] button`).click();
  await expect(calendar).toBeHidden();
}
