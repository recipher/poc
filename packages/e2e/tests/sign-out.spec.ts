import type { FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn, bridged, open } from "./frames";
import { expect, test, user } from "./test";

const alice = user("alice");

/** Signs out through the User menu in the Shell's header. */
async function signOut(shell: Page | FrameLocator) {
  const menu = shell.getByRole("menu");
  await open(
    shell.locator("header").getByRole("button", { name: alice.name }),
    menu,
  );
  await menu.getByRole("menuitem", { name: "Sign out" }).click();
}

/** The stub's sign-in page, at the top of `page`. */
async function expectSignIn(page: Page) {
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
}

test.use({ viewport: { width: 1280, height: 800 } });

test("signing out from the Shell lands on the sign-in page", async ({
  page,
}) => {
  await page.goto(`${urls.shell}/home`);

  await signOut(page);

  await expectSignIn(page);
});

test("signing out from a Bridged Shell takes the whole window to the sign-in page", async ({
  page,
}) => {
  await page.goto(`${urls.home}/`);
  const { core } = bridged(page);

  await signOut(core);

  await expectSignIn(page);
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("after signing out, another App's page is signed out on its next request", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto(`${urls.worker}/`);
  await expect(bridged(other).app.getByTestId("user")).toHaveText(alice.name);

  await page.goto(`${urls.shell}/home`);
  await signOut(page);
  await expectSignIn(page);

  await other.reload();
  await expectSignIn(other);
});

test("after signing out, another page is signed out when it becomes visible again", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto(`${urls.shell}/account`);
  await expect(
    appIn(other).getByRole("heading", { name: "Accounts" }),
  ).toBeVisible();

  await page.goto(`${urls.shell}/home`);
  await signOut(page);
  await expectSignIn(page);

  // Both pages count as visible in headless Chromium, so the other page is
  // told it's been looked at again. Retried until the page has hydrated.
  await expect(async () => {
    await other
      .evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
      .catch(() => {
        // Already navigating away.
      });
    await expect(other).toHaveURL((url) => url.href.startsWith(stubUrl), {
      timeout: 1000,
    });
  }).toPass();
  await expectSignIn(other);
});
