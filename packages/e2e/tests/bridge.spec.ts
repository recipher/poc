import type { Page } from "@playwright/test";

import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { aliceChen } from "./workers";
import { apps, bridged, frameUrl } from "./frames";

test.describe("an app at its own URL", () => {
  test("shows inside the shell's layout and keeps its URL", async ({
    page,
  }) => {
    await page.goto(`${urls.worker}/workers/${aliceChen.id}`);
    const { core, app } = bridged(page);

    await expect(apps(core)).toBeVisible();
    await expect(
      app.getByRole("heading", { name: aliceChen.name }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${urls.worker}/workers/${aliceChen.id}`);
    await expect(page).toHaveTitle(aliceChen.name);
  });

  test("keeps its URL and title in step as it navigates", async ({ page }) => {
    await page.goto(`${urls.worker}/`);
    const { app } = bridged(page);
    await app.getByRole("link", { name: aliceChen.name }).click();

    await expect(page).toHaveURL(`${urls.worker}/workers/${aliceChen.id}`);
    await expect(page).toHaveTitle(aliceChen.name);
  });

  test("goes back and forward through the app's pages", async ({ page }) => {
    await page.goto(`${urls.worker}/`);
    const { app } = bridged(page);
    await app.getByRole("link", { name: aliceChen.name }).click();
    await expect(page).toHaveURL(`${urls.worker}/workers/${aliceChen.id}`);

    await page.goBack();
    await expect(page).toHaveURL(`${urls.worker}/`);
    await expect(page).toHaveTitle("Workers");
    await expect(app.getByRole("heading", { name: "Workers" })).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(`${urls.worker}/workers/${aliceChen.id}`);
    await expect(page).toHaveTitle(aliceChen.name);
    await expect(
      app.getByRole("heading", { name: aliceChen.name }),
    ).toBeVisible();
  });

  test("passes the hash through to the app", async ({ page }) => {
    await page.goto(`${urls.worker}/workers/${aliceChen.id}#notes`);

    await expect(
      bridged(page).app.getByRole("heading", { name: aliceChen.name }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      `${urls.worker}/workers/${aliceChen.id}#notes`,
    );
    await expect
      .poll(() => frameUrl(page, urls.worker))
      .toBe(`${urls.worker}/workers/${aliceChen.id}#notes`);
  });

  test("shows a missing page inside the shell's layout too", async ({
    page,
  }) => {
    await page.goto(`${urls.worker}/nope`);
    const { core, app } = bridged(page);

    await expect(apps(core)).toBeVisible();
    await expect(app.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(page).toHaveURL(`${urls.worker}/nope`);
  });

  test("leaves for another app's own URL from the sidebar", async ({
    page,
  }) => {
    await page.goto(`${urls.worker}/`);
    await apps(bridged(page).core)
      .getByRole("link", { name: "Account" })
      .click();

    await expect(page).toHaveURL(`${urls.account}/`);
    await expect(
      bridged(page).app.getByRole("heading", { name: "Accounts" }),
    ).toBeVisible();
  });
});

/**
 * The page's requests, once it has signed in to the App at `url`: the App's
 * own URL signs in at the top level, then shows the Bridge.
 */
async function signedInAt(page: Page, url: string) {
  await page.goto(`${url}/`);
  await expect(apps(bridged(page).core)).toBeVisible();
  return page.request;
}

test.describe("framing", () => {
  test("an app may be framed only by the shell and its own bridge", async ({
    page,
  }) => {
    const request = await signedInAt(page, urls.worker);
    const response = await request.get(`${urls.worker}/`, {
      maxRedirects: 0,
      headers: { "Sec-Fetch-Dest": "iframe" },
    });

    expect(response.headers()["content-security-policy"]).toBe(
      `frame-ancestors 'self' ${urls.shell}`,
    );
  });

  test("a missing page is restricted too", async ({ page }) => {
    const request = await signedInAt(page, urls.worker);
    const response = await request.get(`${urls.worker}/nope`, {
      maxRedirects: 0,
      headers: { "Sec-Fetch-Dest": "iframe" },
    });

    expect(response.status()).toBe(404);
    expect(response.headers()["content-security-policy"]).toBe(
      `frame-ancestors 'self' ${urls.shell}`,
    );
  });

  test("the shell may be framed only by the apps", async ({ request }) => {
    const response = await request.get(`${urls.shell}/worker`);

    expect(response.headers()["content-security-policy"]).toBe(
      `frame-ancestors 'self' ${urls.home} ${urls.worker} ${urls.account}`,
    );
  });

  test("a page elsewhere can't frame an app", async ({ page }) => {
    // A page on the home app's origin is neither the shell nor the account app's
    // own bridge, so the account app refuses to load in its frame.
    await page.route(`${urls.home}/elsewhere`, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<iframe src="${urls.account}/"></iframe>`,
      }),
    );
    await page.goto(`${urls.home}/elsewhere`);

    await expect.poll(() => frameUrl(page, urls.account)).toBeUndefined();
  });
});
