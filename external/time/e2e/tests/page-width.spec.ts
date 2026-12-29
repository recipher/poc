import type { Page } from "@playwright/test";

import { timeUrl } from "../config.ts";
import { expect, open, sidewaysScroll, test } from "../test.ts";

// What only a browser lays out: the page keeps to the space beside the
// sidebar, which shows from 768 px, as alice, whose App header has the most
// Sections. What's too wide scrolls by itself. It changes nothing.

const pages = [
  {
    path: "/team",
    shown: (page: Page) => page.getByRole("link", { name: "Team" }),
  },
  {
    path: "/my-time-off",
    shown: (page: Page) => page.getByRole("link", { name: "My time off" }),
  },
  {
    path: "/entitlements",
    shown: (page: Page) => page.getByRole("table", { name: "Entitlements" }),
  },
  {
    path: "/policies/KR",
    shown: (page: Page) =>
      page.getByRole("table", { name: "South Korea Policy" }),
  },
];

for (const { path, shown } of pages) {
  test(`keeps ${path} beside the sidebar on a tablet`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await open(page, `${timeUrl}${path}`);
    await expect(shown(page)).toBeVisible();
    for (const width of [768, 810, 1024]) {
      await page.setViewportSize({ width, height: 1024 });
      await expect.poll(() => sidewaysScroll(page), `${width} px wide`).toBe(0);
    }
  });
}

test("reaches every Section by scrolling their row, 768 px wide", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await open(page, `${timeUrl}/team`);
  const sections = page.getByRole("navigation", { name: "Sections" });
  const last = sections.getByRole("link").last();
  await expect(last).not.toBeInViewport({ ratio: 1 });

  await sections.hover();
  await page.mouse.wheel(1000, 0);

  await expect(last).toBeInViewport({ ratio: 1 });
  expect(await sidewaysScroll(page)).toBe(0);
});

for (const { path, name } of [
  { path: "/entitlements", name: "Entitlements" },
  { path: "/policies/KR", name: "South Korea Policy" },
]) {
  test(`scrolls the ${name} table by itself, its first column and the Shell header staying put, 768 px wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 400 });
    await open(page, `${timeUrl}${path}`);
    const table = page.getByRole("table", { name });
    const pinned = table.getByRole("columnheader").first();
    await expect(table).toBeVisible();

    const scrolled = await table.evaluate(({ parentElement }) => {
      parentElement!.scrollLeft = 0;
      parentElement!.scrollLeft = 60;
      return parentElement!.scrollLeft;
    });
    expect(scrolled).toBeGreaterThan(0);
    const [scroller, column] = [
      await table.locator("..").boundingBox(),
      await pinned.boundingBox(),
    ];
    expect(column!.x).toBeCloseTo(scroller!.x, 0);

    await page.evaluate(() => window.scrollTo(0, 200));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const header = page.locator("[data-slot=sidebar-inset] > header");
    expect((await header.boundingBox())!.y).toBe(0);
  });
}

test("keeps the bar of the page that sets a Policy up at the bottom, 768 px wide", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 400 });
  await open(page, `${timeUrl}/policies/set-up/PH`);
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(next).toBeInViewport({ ratio: 1 });
  // There's more page below, so only sticking holds the bar in view.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    ),
  ).toBeGreaterThan(100);
  expect(await sidewaysScroll(page)).toBe(0);
});
