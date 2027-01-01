import { globSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { examples, viewportOf } from "./examples.ts";

/** An example's picture, before the theme and `.png` are added to its name. */
function picture(id: string) {
  return `${id}.png`.split("/");
}

test.beforeEach(async ({ page }) => {
  // The page's clock stands still but for `runFor`, so the date never
  // changes, and a toast can't leave while its picture is taken.
  await page.clock.install({ time: "2027-03-15T09:00:00Z" });
  await page.clock.pauseAt("2027-03-15T10:00:00Z");
  // A loading sidebar's lines are of random widths.
  await page.addInitScript(() => {
    Math.random = () => 0.5;
  });
});

/** Waits for the flags, each loaded by itself: React shows them on a timer. */
async function flagsDrawn(page: Page) {
  await expect(async () => {
    const loading = page.locator("[data-slot=flag-placeholder]");
    if ((await loading.count()) > 0) await page.clock.runFor(300);
    expect(await loading.count()).toBe(0);
  }).toPass();
}

for (const id of examples) {
  test(id, async ({ mount, page }) => {
    await page.setViewportSize(viewportOf(id));
    await mount(id);
    // Long enough for what appears a moment after it's asked for.
    await page.clock.runFor(1000);
    await flagsDrawn(page);
    await expect(page).toHaveScreenshot(picture(id), { fullPage: true });
  });
}

test("red turning to orange changes a picture", async ({ mount, page }) => {
  await mount("button/Variants");
  await page.clock.runFor(1000);
  await page.addStyleTag({
    content: `
      :root { --destructive: oklch(0.577 0.22 45) !important; }
      .dark { --destructive: oklch(0.704 0.17 45) !important; }
    `,
  });
  await expect(page).not.toHaveScreenshot(picture("button/Variants"), {
    fullPage: true,
  });
});

test("every picture belongs to an example", () => {
  const { project, config } = test.info();
  const folder = join(import.meta.dirname, "../pictures");
  const expected = examples.map((id) => `${id}-${project.name}.png`);
  const strays = globSync(`**/*-${project.name}.png`, { cwd: folder }).filter(
    (file) => !expected.includes(file),
  );
  if (config.updateSnapshots === "none") expect(strays).toEqual([]);
  else for (const file of strays) rmSync(join(folder, file));
});
