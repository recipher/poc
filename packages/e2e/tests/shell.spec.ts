import { expect, test } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn, apps, frameUrl } from "./frames";

test.describe("an app at the shell's URL", () => {
  test("shows inside the shell's layout", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);

    await expect(apps(page)).toBeVisible();
    await expect(
      appIn(page).getByRole("heading", { name: "Worker" }),
    ).toBeVisible();
  });

  test("keeps the shell's URL and title in step as it navigates", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker`);
    await appIn(page).getByRole("link", { name: "Job 42" }).click();

    await expect(page).toHaveURL(`${urls.shell}/worker/jobs/42`);
    await expect(page).toHaveTitle("Job 42");
  });

  test("goes back and forward through the app's pages", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);
    const app = appIn(page);
    await app.getByRole("link", { name: "Job 42" }).click();
    await expect(page).toHaveURL(`${urls.shell}/worker/jobs/42`);

    await page.goBack();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(app.getByRole("heading", { name: "Worker" })).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(`${urls.shell}/worker/jobs/42`);
    await expect(app.getByRole("heading", { name: "Job 42" })).toBeVisible();
  });

  test("opens deep links, hash included", async ({ page }) => {
    await page.goto(`${urls.shell}/worker/jobs/42#notes`);

    await expect(
      appIn(page).getByRole("heading", { name: "Job 42" }),
    ).toBeVisible();
    await expect
      .poll(() => frameUrl(page, urls.worker))
      .toBe(`${urls.worker}/jobs/42#notes`);
  });

  test("switches apps from the sidebar", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);
    await apps(page).getByRole("link", { name: "Account" }).click();

    await expect(page).toHaveURL(`${urls.shell}/account`);
    await expect(
      appIn(page).getByRole("heading", { name: "Account" }),
    ).toBeVisible();
  });

  test("drops a bridge marker it was opened with", async ({ page }) => {
    await page.goto(`${urls.shell}/worker?_shell=bridge`);

    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(
      apps(page).getByRole("link", { name: "Account" }),
    ).toHaveAttribute("href", "/account");
  });
});
