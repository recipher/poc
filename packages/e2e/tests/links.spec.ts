import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { appIn } from "./frames";

test.describe("a link to another App's Location", () => {
  test("shows the target in the Shell without reloading it, and Back returns", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    await expect(
      appIn(page).getByRole("heading", { name: "Home" }),
    ).toBeVisible();
    // Home has hydrated once it has reported its Location, and with it heard
    // that the Shell carries out Navigation requests.
    await expect(page).toHaveTitle("Home");
    // Survives only while the Shell's page does.
    await page.evaluate(() => {
      (window as { notReloaded?: boolean }).notReloaded = true;
    });

    await appIn(page)
      .getByRole("link", { name: /Active workers/ })
      .click();

    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    expect(
      await page.evaluate(
        () => (window as { notReloaded?: boolean }).notReloaded,
      ),
    ).toBe(true);

    await page.goBack();

    await expect(
      appIn(page).getByRole("heading", { name: "Home" }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${urls.shell}/home`);
  });
});
