import { expect, test } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn, bridged, frameUrl } from "./frames";

// Every app, not just the worker, shows its title and keeps a URL's hash in
// both URL styles.
for (const [slug, title] of [
  ["home", "Home"],
  ["worker", "Workers"],
  ["account", "Accounts"],
] as const) {
  test.describe(`the ${slug} app`, () => {
    test("at the shell's URL, shows its title and keeps the hash", async ({
      page,
    }) => {
      await page.goto(`${urls.shell}/${slug}#top`);

      await expect(
        appIn(page).getByRole("heading", { name: title }),
      ).toBeVisible();
      await expect(page).toHaveTitle(title);
      await expect(page).toHaveURL(`${urls.shell}/${slug}#top`);
      await expect
        .poll(() => frameUrl(page, urls[slug]))
        .toBe(`${urls[slug]}/#top`);
    });

    test("at its own URL, shows its title and keeps the hash", async ({
      page,
    }) => {
      await page.goto(`${urls[slug]}/#top`);

      await expect(
        bridged(page).app.getByRole("heading", { name: title }),
      ).toBeVisible();
      await expect(page).toHaveTitle(title);
      await expect(page).toHaveURL(`${urls[slug]}/#top`);
      await expect
        .poll(() => frameUrl(page, urls[slug]))
        .toBe(`${urls[slug]}/#top`);
    });
  });
}
