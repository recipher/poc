import type { Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { expect, test } from "./test";

/** Acme Construction, a seeded Account with the full set of tabs. */
const acmeId = "01KH2DJ200SHCYE5YWRWCEN6CD";

async function frameSidewaysScroll(page: Page) {
  return appIn(page)
    .locator(":root")
    .evaluate((root) => root.scrollWidth - root.clientWidth);
}

async function pageSidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

// On a tablet (Shell at 824 px so the framed Account page is 768 px wide),
// Account's TabBar scrolls within its own column instead of making the page
// scroll sideways.
test("keeps an Account's page within its width on a tablet and reaches its last tab by scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 824, height: 1024 });
  await page.goto(`${urls.shell}/account/accounts/${acmeId}`);

  const app = appIn(page);
  const tabs = app.getByRole("navigation", { name: "Account" });
  await expect(tabs).toBeVisible();

  await expect.poll(() => frameSidewaysScroll(page)).toBe(0);
  expect(await pageSidewaysScroll(page)).toBe(0);
  expect(
    await tabs.evaluate((nav) => nav.scrollHeight - nav.clientHeight),
  ).toBe(0);

  const last = tabs.getByRole("link").last();
  await expect(last).not.toBeInViewport({ ratio: 0.99 });

  await tabs.hover();
  await page.mouse.wheel(1000, 0);

  await expect(last).toBeInViewport({ ratio: 0.99 });
  expect(await frameSidewaysScroll(page)).toBe(0);
  expect(await pageSidewaysScroll(page)).toBe(0);
});
