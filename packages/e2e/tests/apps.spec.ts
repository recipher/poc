import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { appIn, bridged, frameUrl } from "./frames";

// Every app, not just the worker, shows its title and keeps a URL's hash in
// both URL styles. Each with where its `/` lands: Access's redirects to its
// list of Users.
for (const [slug, title, landing] of [
  ["home", "Home", "/"],
  ["worker", "Workers", "/"],
  ["account", "Accounts", "/"],
  ["access", "Users", "/users"],
] as const) {
  // The Shell URL of where the App's `/` lands.
  const shellPath = landing === "/" ? `/${slug}` : `/${slug}${landing}`;

  test.describe(`the ${slug} app`, () => {
    test("at the shell's URL, shows its title and keeps the hash", async ({
      page,
    }) => {
      await page.goto(`${urls.shell}/${slug}#top`);

      await expect(
        appIn(page).getByRole("heading", { name: title }),
      ).toBeVisible();
      await expect(page).toHaveTitle(title);
      await expect(page).toHaveURL(`${urls.shell}${shellPath}#top`);
      await expect
        .poll(() => frameUrl(page, urls[slug]))
        .toBe(`${urls[slug]}${landing}#top`);
    });

    test("hydrates in the shell without a mismatch", async ({ page }) => {
      // React logs a mismatch, such as the bridge fallback's script rendering
      // differently on the server and in the browser, as a console error.
      const mismatches: string[] = [];
      page.on("console", (message) => {
        if (/hydrat/i.test(message.text())) mismatches.push(message.text());
      });

      await page.goto(`${urls.shell}/${slug}`);
      await expect(
        appIn(page).getByRole("heading", { name: title }),
      ).toBeVisible();
      // The app has hydrated once it has reported its location.
      await expect(page).toHaveTitle(title);

      expect(mismatches).toEqual([]);
    });

    test("at its own URL, shows its title and keeps the hash", async ({
      page,
    }) => {
      await page.goto(`${urls[slug]}/#top`);

      await expect(
        bridged(page).app.getByRole("heading", { name: title }),
      ).toBeVisible();
      await expect(page).toHaveTitle(title);
      await expect(page).toHaveURL(`${urls[slug]}${landing}#top`);
      await expect
        .poll(() => frameUrl(page, urls[slug]))
        .toBe(`${urls[slug]}${landing}#top`);
    });
  });
}
