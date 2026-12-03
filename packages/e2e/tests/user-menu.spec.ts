import type { Locator } from "@playwright/test";

import { urls } from "../playwright.config";
import { bridged } from "./frames";
import { expect, test, user } from "./test";

const alice = user("alice");
const large = { width: 1280, height: 800 };
const small = { width: 390, height: 844 };

/**
 * Clicks `trigger` until `surface` shows: a click that lands before the
 * page hydrates does nothing.
 */
async function open(trigger: Locator, surface: Locator) {
  await expect(async () => {
    await trigger.click();
    await expect(surface).toBeVisible({ timeout: 1000 });
  }).toPass();
}

test.describe("the User menu", () => {
  test("shows the User's name, and their email in its menu, on a large screen", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.shell}/home`);
    const header = page.locator("header");

    await expect(
      header.getByRole("button", { name: `Account: ${alice.name}` }),
    ).toBeHidden();
    const menu = page.getByRole("menu");
    await open(header.getByRole("button", { name: alice.name }), menu);

    await expect(menu.getByText(alice.email)).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
  });

  test("shows the User's name and email in a sheet on a small screen", async ({
    page,
  }) => {
    await page.setViewportSize(small);
    await page.goto(`${urls.shell}/home`);
    const header = page.locator("header");

    await expect(
      header.getByRole("button", { name: alice.name, exact: true }),
    ).toBeHidden();
    const sheet = page.getByRole("dialog");
    await open(
      header.getByRole("button", { name: `Account: ${alice.name}` }),
      sheet,
    );

    await expect(
      sheet.getByRole("heading", { name: alice.name }),
    ).toBeVisible();
    await expect(sheet.getByText(alice.email)).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("shows in a Bridged Shell too", async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.home}/`);
    const { core } = bridged(page);

    const menu = core.getByRole("menu");
    await open(
      core.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );

    await expect(menu.getByText(alice.email)).toBeVisible();
  });
});
