import type { Page } from "@playwright/test";

import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { timeUrl } from "../stub/config.ts";
import { seededWorker } from "./workers";
import { appIn, apps, bridged, frameUrl } from "./frames";

test.describe("an app at its own URL", () => {
  test("shows inside the shell's layout and keeps its URL", async ({
    page,
  }) => {
    await page.goto(`${urls.worker}/workers/${seededWorker.id}`);
    const { core, app } = bridged(page);

    await expect(apps(core)).toBeVisible();
    await expect(
      app.getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${urls.worker}/workers/${seededWorker.id}`);
    await expect(page).toHaveTitle(seededWorker.name);
  });

  test("keeps its URL and title in step as it navigates", async ({ page }) => {
    await page.goto(`${urls.worker}/`);
    const { app } = bridged(page);
    await app.getByRole("link", { name: seededWorker.name }).click();

    await expect(page).toHaveURL(`${urls.worker}/workers/${seededWorker.id}`);
    await expect(page).toHaveTitle(seededWorker.name);
  });

  test("goes back and forward through the app's pages", async ({ page }) => {
    await page.goto(`${urls.worker}/`);
    const { app } = bridged(page);
    await app.getByRole("link", { name: seededWorker.name }).click();
    await expect(page).toHaveURL(`${urls.worker}/workers/${seededWorker.id}`);

    await page.goBack();
    await expect(page).toHaveURL(`${urls.worker}/`);
    await expect(page).toHaveTitle("Workers");
    await expect(
      app.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(`${urls.worker}/workers/${seededWorker.id}`);
    await expect(page).toHaveTitle(seededWorker.name);
    await expect(
      app.getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
  });

  test("passes the hash through to the app", async ({ page }) => {
    await page.goto(`${urls.worker}/workers/${seededWorker.id}#notes`);

    await expect(
      bridged(page).app.getByRole("heading", { name: seededWorker.name }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      `${urls.worker}/workers/${seededWorker.id}#notes`,
    );
    await expect
      .poll(() => frameUrl(page, urls.worker))
      .toBe(`${urls.worker}/workers/${seededWorker.id}#notes`);
  });

  test("shows a missing page inside the shell's layout too", async ({
    page,
  }) => {
    await page.goto(`${urls.worker}/nope`);
    const { core, app } = bridged(page);

    await expect(apps(core)).toBeVisible();
    await expect(app.getByText("Not found", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${urls.worker}/nope`);
  });

  test("leaves for another app's Shell URL from the sidebar", async ({
    page,
  }) => {
    await page.goto(`${urls.worker}/`);
    await apps(bridged(page).core)
      .getByRole("link", { name: "Account" })
      .click();

    await expect(page).toHaveURL(`${urls.shell}/account`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Account" }),
    ).toBeVisible();
  });
});

test.describe("Access, the Next.js App, at its own URL", () => {
  test("shows inside the shell's layout and keeps its URL and hash", async ({
    page,
  }) => {
    await page.goto(`${urls.access}/?q=okafor#top`);
    const { core, app } = bridged(page);

    await expect(apps(core)).toBeVisible();
    await expect(
      app.getByRole("heading", { level: 1, name: "Access" }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${urls.access}/?q=okafor#top`);
    await expect(page).toHaveTitle("Users");
  });

  test("shows a missing page inside the shell's layout too", async ({
    page,
  }) => {
    await page.goto(`${urls.access}/nope`);
    const { core, app } = bridged(page);

    await expect(apps(core)).toBeVisible();
    await expect(app.getByText("Not found", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${urls.access}/nope`);
  });
});

/**
 * The final response to the Shell's frame of the App at `slug` and `path`,
 * the framed load (`Sec-Fetch-Dest: iframe`) the App's CSP guards. Read from
 * the browser, since only it resolves the packages' `*.localhost` hostnames.
 */
async function framedAt(
  page: Page,
  path: string,
  slug: "worker" | "access" = "worker",
) {
  const framed = page.waitForResponse((response) => {
    const request = response.request();
    return (
      response.url() === `${urls[slug]}${path}` &&
      request.resourceType() === "document" &&
      request.frame() !== page.mainFrame() &&
      (response.status() < 300 || response.status() >= 400)
    );
  });
  await page.goto(`${urls.shell}/${slug}${path}`);
  return framed;
}

test.describe("framing", () => {
  // A React Router App, and Access, the Next.js one.
  for (const slug of ["worker", "access"] as const) {
    test(`the ${slug} app may be framed only by the shell and its own bridge`, async ({
      page,
    }) => {
      const response = await framedAt(page, "/", slug);

      expect(response.headers()["content-security-policy"]).toBe(
        `frame-ancestors 'self' ${urls.shell}`,
      );
    });

    test(`a missing page of the ${slug} app is restricted too`, async ({
      page,
    }) => {
      const response = await framedAt(page, "/nope", slug);

      expect(response.status()).toBe(404);
      expect(response.headers()["content-security-policy"]).toBe(
        `frame-ancestors 'self' ${urls.shell}`,
      );
    });
  }

  test("the shell may be framed only by the apps", async ({ page }) => {
    const response = await page.goto(`${urls.shell}/worker`);

    expect(response?.headers()["content-security-policy"]).toBe(
      // Time's is its stand-in's, the one External App with an address here.
      `frame-ancestors 'self' ${urls.home} ${urls.worker} ${timeUrl} ${urls.account} ${urls.access} ${urls.service} ${urls.inbox} ${urls.settings}`,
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
