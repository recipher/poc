import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { seededWorker } from "./workers";

test.describe("the Workers list in the Shell", () => {
  test("pages through the seeded Workers with Next and Previous", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker`);
    const app = appIn(page);
    const list = app.getByRole("region", { name: "Workers" });
    const pages = list.getByRole("navigation", { name: "Pages" });
    const rows = list.getByRole("listitem");

    // Other specs add Workers while this one runs, so it doesn't count the
    // pages, and it knows page 1 by the first seeded Worker by name.
    await expect(pages).toContainText(/^1 to 10 of \d+/);
    await expect(rows).toHaveCount(10);
    await expect(rows.first()).toContainText(seededWorker.name);
    // Title set once the App has hydrated and reported its Location.
    await expect(page).toHaveTitle("Workers");

    await pages.getByRole("link", { name: "Next page" }).click();

    await expect(pages).toContainText(/^11 to 20 of \d+/);
    await expect(page).toHaveURL(`${urls.shell}/worker?page=2`);
    await expect(rows).toHaveCount(10);
    await expect(rows.first()).not.toContainText(seededWorker.name);

    await pages.getByRole("link", { name: "Previous page" }).click();

    await expect(pages).toContainText(/^1 to 10 of \d+/);
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(rows.first()).toContainText(seededWorker.name);
  });
});
