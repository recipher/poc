import type { Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { maintenanceUrls } from "../stub/config.ts";
import { appIn, apps } from "./frames";
import { expect, test } from "./test";

// Maintenance (ADR 0048), through the servers `playwright.config.ts` starts
// with `POC_MAINTENANCE` set: the Worker under Maintenance, framed by its
// Shell, at its Own URL and in Isolation; then the whole suite. As alice,
// an Administrator, whom it keeps out like everyone else. In Tokyo, so the
// page's script shows its until, 12:00 UTC, in the browser's time zone.

const heading = "Worker is under maintenance";
const message = "The Worker is moving to a new database.";
const expected = "Expected back by 1 January 2099 at 21:00 GMT+9.";

test.use({ locale: "en-GB", timezoneId: "Asia/Tokyo" });

/**
 * Signs alice in to the suite's Shell, whose Session the Shells under
 * Maintenance share: they're at its hostname, and cookies ignore ports.
 */
async function signInToShell(page: Page) {
  await page.goto(`${urls.shell}/home`);
  await expect(apps(page)).toBeVisible();
}

test.describe("an App under Maintenance", () => {
  test("shows the maintenance page in the Shell's frame, and is marked in the navigation", async ({
    page,
  }) => {
    await signInToShell(page);
    await page.goto(`${maintenanceUrls.shell}/home`);

    const worker = apps(page).getByRole("link", {
      name: "Worker (under maintenance)",
    });
    await expect(worker).toBeVisible();
    await expect(
      apps(page).getByRole("link", { name: "Account", exact: true }),
    ).toBeVisible();
    await worker.click();

    await expect(page).toHaveURL(`${maintenanceUrls.shell}/worker`);
    const app = appIn(page);
    await expect(app.getByRole("heading", { name: heading })).toBeVisible();
    await expect(app.getByText(message)).toBeVisible();
    await expect(app.getByText(expected)).toBeVisible();
    // The rest of the suite stays usable.
    await expect(apps(page)).toBeVisible();
  });

  test("shows the maintenance page at its Own URL, with 503 and Retry-After, before any sign-in", async ({
    page,
  }) => {
    const response = await page.goto(`${maintenanceUrls.worker}/workers`);

    expect(response?.status()).toBe(503);
    expect(Number(response?.headers()["retry-after"])).toBeGreaterThan(0);
    await expect(page).toHaveURL(`${maintenanceUrls.worker}/workers`);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(message)).toBeVisible();
    // No Bridge: the page is the App's own.
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("shuts its sign-in too", async ({ page }) => {
    const response = await page.request.get(
      `${maintenanceUrls.worker}/auth/login?returnTo=%2F`,
      { maxRedirects: 0 },
    );

    expect(response.status()).toBe(503);
  });

  test("shows the maintenance page in Isolation", async ({ page }) => {
    const response = await page.goto(`${maintenanceUrls.isolatedWorker}/`);

    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(expected)).toBeVisible();
  });
});

test.describe("an App under Maintenance, without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows when it's expected back in UTC", async ({ page }) => {
    await page.goto(`${maintenanceUrls.worker}/workers`);

    await expect(
      page.getByText("Expected back by 12:00 UTC on 1 January 2099."),
    ).toBeVisible();
  });
});

test.describe("the whole suite under Maintenance", () => {
  test("has the Shell show the maintenance page itself, framing nothing", async ({
    page,
  }) => {
    await signInToShell(page);

    const response = await page.goto(`${maintenanceUrls.suiteShell}/worker`);

    expect(response?.status()).toBe(503);
    expect(response?.headers()["retry-after"]).toBeUndefined();
    await expect(
      page.getByRole("heading", { name: "Pock is under maintenance" }),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(apps(page)).toHaveCount(0);
  });
});
