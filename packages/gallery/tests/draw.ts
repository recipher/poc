import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { viewportOf } from "./examples.ts";

/** Playwright's `mount` fixture, as far as the gallery uses it. */
type Mount = (id: string) => Promise<unknown>;

/** Draws one example, settled: the same every time, whatever today is. */
export async function draw(id: string, page: Page, mount: Mount) {
  // The page's clock stands still but for `runFor`, so the date never
  // changes, and a toast can't leave while its picture is taken.
  await page.clock.install({ time: "2027-03-15T09:00:00Z" });
  await page.clock.pauseAt("2027-03-15T10:00:00Z");
  // A loading sidebar's lines are of random widths.
  await page.addInitScript(() => {
    Math.random = () => 0.5;
  });
  await page.setViewportSize(viewportOf(id));
  await mount(id);
  // Long enough for what appears a moment after it's asked for.
  await page.clock.runFor(1000);
  await flagsDrawn(page);
}

/** Waits for the flags, each loaded by itself: React shows them on a timer. */
async function flagsDrawn(page: Page) {
  await expect(async () => {
    const loading = page.locator("[data-slot=flag-placeholder]");
    if ((await loading.count()) > 0) await page.clock.runFor(300);
    expect(await loading.count()).toBe(0);
  }).toPass();
}
