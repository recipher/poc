import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { appIn } from "./frames";

test.describe("the Workers list in the Shell", () => {
  test("pages through the seeded Workers with Next and Previous", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker`);
    const app = appIn(page);
    const list = app.getByRole("region", { name: "Workers" });
    const pages = list.getByRole("navigation", { name: "Pages" });
    const rows = list.getByRole("listitem");

    await expect(pages).toContainText("Page 1 of 5");
    await expect(rows).toHaveCount(10);
    // Title set once the App has hydrated and reported its Location.
    await expect(page).toHaveTitle("Workers");
    const first = await rows.allTextContents();

    await pages.getByRole("link", { name: "Next page" }).click();

    await expect(pages).toContainText("Page 2 of 5");
    await expect(page).toHaveURL(`${urls.shell}/worker?page=2`);
    await expect(rows).toHaveCount(10);
    const second = await rows.allTextContents();
    expect(second).not.toEqual(first);

    await pages.getByRole("link", { name: "Previous page" }).click();

    await expect(pages).toContainText("Page 1 of 5");
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    expect(await rows.allTextContents()).toEqual(first);
  });
});
