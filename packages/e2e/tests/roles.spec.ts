import type { BrowserContext, Page } from "@playwright/test";

import { isolatedWorkerUrl, urls } from "../playwright.config";
import { appIn, apps, bridged } from "./frames";
import { expect, signInAtStub, test } from "./test";

// Only Administrators see Access and Service. alice is one, and not bob: by
// FGA's tuple, which global setup writes, for Access's gate (`can_view` on
// `app:access`, ADR 0036), and by the stub's role for the navigation and
// Service, until they ask FGA too.

test.describe("an Administrator", () => {
  test("sees Access in the Shell's navigation", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    await expect(
      apps(page).getByRole("link", { name: "Access" }),
    ).toHaveAttribute("href", "/access");
  });

  test("sees Service in the Shell's navigation, and opens it", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const service = apps(page).getByRole("link", { name: "Service" });
    await expect(service).toHaveAttribute("href", "/service");

    await service.click();

    // The Trails are Service's default page.
    await expect(page).toHaveURL(`${urls.shell}/service`);
    await expect(
      appIn(page).getByRole("heading", { name: "Trails" }),
    ).toBeVisible();
    await expect(page).toHaveTitle("Trails");
  });

  test("sees Service pinned to the bottom of the Shell's sidebar", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const nav = apps(page);
    const footer = nav.locator('[data-sidebar="footer"]');
    const service = footer.getByRole("link", { name: "Service" });
    await expect(service).toBeVisible();

    // Below the main list, at the bottom of the window.
    const serviceBox = await service.boundingBox();
    const accessBox = await nav
      .getByRole("link", { name: "Access" })
      .boundingBox();
    const viewport = page.viewportSize();
    if (!serviceBox || !accessBox || !viewport) {
      throw new Error("not laid out");
    }
    expect(serviceBox.y).toBeGreaterThan(accessBox.y + accessBox.height);
    expect(viewport.height - (serviceBox.y + serviceBox.height)).toBeLessThan(
      24,
    );
  });

  test("sees Access, inert, in an Isolated App's navigation", async ({
    page,
  }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    await expect(
      apps(page).getByRole("link", { name: "Access" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

test.describe("a User who isn't an Administrator", () => {
  test.use({ user: "bob" });

  test("doesn't see Access in the Shell's navigation", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    const nav = apps(page);
    await expect(nav.getByRole("link", { name: "Account" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Access" })).toHaveCount(0);
  });

  test("doesn't see Service in the Shell's navigation", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    const nav = apps(page);
    await expect(nav.getByRole("link", { name: "Account" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Service" })).toHaveCount(0);
  });

  test("doesn't see Access in an Isolated App's navigation", async ({
    page,
  }) => {
    await page.goto(`${isolatedWorkerUrl}/`);

    const nav = apps(page);
    await expect(nav.getByRole("link", { name: "Account" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Access" })).toHaveCount(0);
  });

  for (const path of [
    "/access",
    "/access/anything",
    "/service",
    "/service/anything",
  ]) {
    test(`gets not found at the Shell URL ${path}, with no frame`, async ({
      page,
    }) => {
      // Signed in to the Shell first, so the load gets the Shell's answer,
      // not its sign-in page.
      await page.goto(`${urls.shell}/home`);
      await expect(apps(page)).toBeVisible();

      const response = await page.goto(`${urls.shell}${path}`);

      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
    });
  }

  test("gets not found at Access's Own URL, through the Bridge", async ({
    page,
  }) => {
    await page.goto(`${urls.access}/anything`);
    const { core } = bridged(page);

    await expect(core.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(core.locator("iframe")).toHaveCount(0);
    await expect(page).toHaveURL(`${urls.access}/anything`);
  });
});

/**
 * Makes the Shell's Session and an App's disagree: the Shell signs in as
 * alice, an Administrator, and then the stub's session becomes bob's, so the
 * App (Access or Service), which hasn't signed in yet, signs in as bob.
 */
async function shellAsAliceAppAsBob(page: Page, context: BrowserContext) {
  await page.goto(`${urls.shell}/home`);
  await expect(
    appIn(page).getByRole("heading", { name: "Home" }),
  ).toBeVisible();
  await signInAtStub(context, "bob");
}

test.describe("a User who isn't an Administrator, reaching Access anyway", () => {
  test("sees Not permitted, and Access still reports its Location", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/access?q=a#top`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(app.getByTestId("user")).toHaveText("Bob Okafor");
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/access?q=a#top`);
  });

  test("sees Not permitted, not a 404, at a path Access has no page for", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/access/nope`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(app.getByRole("heading", { name: "404" })).toHaveCount(0);
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/access/nope`);
  });

  test("still follows the Shell's theme", async ({ page, context }) => {
    await shellAsAliceAppAsBob(page, context);
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    // Access has hydrated once it has reported its Location.
    await expect(page).toHaveTitle("Not permitted");

    const header = page.locator("header");
    await expect(async () => {
      await header
        .getByRole("button", { name: "Switch to dark theme" })
        .click({ timeout: 1000 });
      await expect(
        header.getByRole("button", { name: "Switch to light theme" }),
      ).toBeVisible({ timeout: 1000 });
    }).toPass();

    await expect(app.locator("html")).toHaveClass(/\bdark\b/);
  });
});

test.describe("a User who isn't an Administrator, reaching Service anyway", () => {
  test("sees Not permitted, and Service still reports its Location", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/service?q=a#top`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      app.getByText("Only Administrators can use Service."),
    ).toBeVisible();
    await expect(app.getByTestId("user")).toHaveText("Bob Okafor");
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/service?q=a#top`);
  });

  test("sees Not permitted, not a 404, at a path Service has no page for", async ({
    page,
    context,
  }) => {
    await shellAsAliceAppAsBob(page, context);

    await page.goto(`${urls.shell}/service/nope`);

    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(app.getByRole("heading", { name: "404" })).toHaveCount(0);
    await expect(page).toHaveTitle("Not permitted");
    await expect(page).toHaveURL(`${urls.shell}/service/nope`);
  });

  test("still follows the Shell's theme", async ({ page, context }) => {
    await shellAsAliceAppAsBob(page, context);
    await page.goto(`${urls.shell}/service`);
    const app = appIn(page);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    // Service has hydrated once it has reported its Location.
    await expect(page).toHaveTitle("Not permitted");

    const header = page.locator("header");
    await expect(async () => {
      await header
        .getByRole("button", { name: "Switch to dark theme" })
        .click({ timeout: 1000 });
      await expect(
        header.getByRole("button", { name: "Switch to light theme" }),
      ).toBeVisible({ timeout: 1000 });
    }).toPass();

    await expect(app.locator("html")).toHaveClass(/\bdark\b/);
  });
});
