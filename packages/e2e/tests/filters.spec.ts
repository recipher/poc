import type { Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn, apps, open } from "./frames";
import { expect, signInAtStub, test } from "./test";
import { seededWorker } from "./workers";

const filtered = `${urls.shell}/worker?archived`;

const filterButton = (page: Page) =>
  appIn(page).getByRole("button", { name: /^Filter/ });

/**
 * Expects `page` to show Worker's list with Show Archived in use. Other specs
 * may Archive Workers, so it knows the list only by one it must not hold.
 */
async function expectArchived(page: Page) {
  const list = appIn(page).getByRole("region", { name: "Workers" });
  await expect(
    list.getByRole("list", { name: "Filters in use" }),
  ).toContainText("Archived");
  await expect(filterButton(page)).toHaveAccessibleName("Filter, 1 in use");
  await expect(list.getByText(seededWorker.name)).toHaveCount(0);
  await expect(page).toHaveURL(filtered);
}

test.describe("a filter chosen in an App in the Shell", () => {
  test("reaches the Shell's address, in place of the history entry, and survives a reload and a shared link", async ({
    page,
    browser,
  }) => {
    await page.goto(`${urls.shell}/home`);
    // Title set once the App has hydrated and reported its Location.
    await expect(page).toHaveTitle("Home");
    await apps(page).getByRole("link", { name: "Worker", exact: true }).click();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(page).toHaveTitle("Workers");
    await expect(appIn(page).getByText(seededWorker.name)).toBeVisible();

    const panel = appIn(page).getByRole("dialog", { name: "Filter Workers" });
    await open(filterButton(page), panel);
    await panel.getByRole("switch", { name: "Show Archived" }).click();
    await expect(page).toHaveURL(filtered);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expectArchived(page);

    await page.reload();
    await expectArchived(page);

    // The link, opened in a browser that has only its address to go by.
    const theirs = await browser.newContext();
    await signInAtStub(theirs, "alice");
    const theirPage = await theirs.newPage();
    await theirPage.goto(page.url());
    await expectArchived(theirPage);
    await theirs.close();

    // One step back leaves Worker: the filter added no entry of its own.
    await page.goBack();
    await expect(page).toHaveURL(`${urls.shell}/home`);
    await expect(
      appIn(page).getByRole("heading", { name: "Home", exact: true }),
    ).toBeVisible();
  });
});
