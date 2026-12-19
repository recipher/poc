import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { appIn, apps, frameUrl } from "./frames";
import { seededWorker } from "./workers";

test.describe("an app at the shell's URL", () => {
  test("shows inside the shell's layout", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);

    await expect(apps(page)).toBeVisible();
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
  });

  test("posts nothing to a frame that hasn't loaded its app yet", async ({
    page,
  }) => {
    // Chrome logs a post to a window at another origin than the one it names,
    // such as a new frame's first blank page, which has the Shell's.
    const mismatches: string[] = [];
    page.on("console", (message) => {
      if (/does not match the recipient window's origin/.test(message.text()))
        mismatches.push(message.text());
    });

    await page.goto(`${urls.shell}/home`);
    await expect(
      appIn(page).getByRole("heading", { name: "Home" }),
    ).toBeVisible();
    await apps(page).getByRole("link", { name: "Worker" }).click();
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();

    expect(mismatches).toEqual([]);
  });

  test("keeps the shell's URL and title in step as it navigates", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/worker`);
    await appIn(page).getByRole("link", { name: seededWorker.name }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/${seededWorker.id}`,
    );
    await expect(page).toHaveTitle(seededWorker.name);
  });

  test("goes back and forward through the app's pages", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);
    const app = appIn(page);
    await app.getByRole("link", { name: seededWorker.name }).click();
    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/${seededWorker.id}`,
    );

    await page.goBack();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(
      app.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/${seededWorker.id}`,
    );
    await expect(
      app.getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
  });

  test("opens deep links, hash included", async ({ page }) => {
    await page.goto(`${urls.shell}/worker/workers/${seededWorker.id}#notes`);

    await expect(
      appIn(page).getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
    await expect
      .poll(() => frameUrl(page, urls.worker))
      .toBe(`${urls.worker}/workers/${seededWorker.id}#notes`);
  });

  test("follows a search without a history entry per keystroke", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/account`);
    await apps(page).getByRole("link", { name: "Worker" }).click();
    await expect(page).toHaveURL(`${urls.shell}/worker`);

    // Slower than the search's debounce, so each keystroke searches.
    const app = appIn(page);
    await app
      .getByRole("searchbox", { name: "Search workers" })
      .pressSequentially("plumb", { delay: 300 });

    await expect(page).toHaveURL(`${urls.shell}/worker?q=plumb`);
    await expect(
      app.getByRole("link", { name: "Lotte Peeters" }),
    ).toBeVisible();
    await expect(
      app.getByRole("link", { name: seededWorker.name }),
    ).toBeHidden();

    await page.goBack();
    await expect(page).toHaveURL(`${urls.shell}/account`);
  });

  test("switches apps from the sidebar", async ({ page }) => {
    await page.goto(`${urls.shell}/worker`);
    await apps(page).getByRole("link", { name: "Account" }).click();

    await expect(page).toHaveURL(`${urls.shell}/account`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Account" }),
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
