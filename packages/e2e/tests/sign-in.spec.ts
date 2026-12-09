import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn } from "./frames";
import { expect, test, user } from "./test";

test.describe("signed out", () => {
  test.use({ user: null });

  test("a Shell URL goes through sign-in and comes back to that URL", async ({
    page,
  }) => {
    const shellUrl = `${urls.shell}/worker?q=plumb#top`;
    await page.goto(shellUrl);

    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
    await page.getByRole("button", { name: user("alice").name }).click();

    await expect(page).toHaveURL(shellUrl);
    await expect(page.locator("header")).toContainText(user("alice").name);
    await expect(
      appIn(page).getByRole("link", { name: "Lotte Peeters" }),
    ).toBeVisible();
  });

  test("the Shell's 404 page requires sign-in", async ({ page }) => {
    await page.goto(`${urls.shell}/nowhere/at/all`);

    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
    await expect(
      page.getByRole("heading", { name: "Sign in as…" }),
    ).toBeVisible();
  });
});

test.describe("the Shell's header", () => {
  test("shows the signed-in User's name", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);

    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(page.locator("header")).toContainText(user("alice").name);
  });

  test.describe("signed in as Bob", () => {
    test.use({ user: "bob" });

    test("shows Bob's name", async ({ page }) => {
      // Home: FGA lets bob, who owns nothing, see no gated App.
      await page.goto(`${urls.shell}/home`);

      await expect(page.locator("header")).toContainText(user("bob").name);
    });
  });
});
