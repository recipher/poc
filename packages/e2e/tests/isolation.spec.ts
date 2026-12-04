import type { Page, Response } from "@playwright/test";

import { isolatedWorkerUrl as worker, urls } from "../playwright.config";
import { apps, frameUrl, open } from "./frames";
import { expect, test, user } from "./test";

const alice = user("alice");
const large = { width: 1280, height: 800 };
const small = { width: 390, height: 844 };

/**
 * Every response from the Isolated Worker's server itself: its pages, its
 * sign-in's `/auth/*`, and its data requests. Not Vite's modules and assets,
 * which no middleware sees.
 */
function served(page: Page) {
  const responses: Response[] = [];
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (
      response.url().startsWith(worker) &&
      (type === "document" || response.url().includes(".data"))
    ) {
      responses.push(response);
    }
  });
  return responses;
}

test.describe("an App in Isolation", () => {
  test("shows its page itself, inside the navigation and header, not a Bridge", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/`);

    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await expect(apps(page)).toBeVisible();
    await expect(
      page.locator("header").getByRole("button", { name: alice.name }),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page).toHaveURL(`${worker}/`);
  });

  test("shows the User's email in the User menu, with no Sign out", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/`);
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );

    await expect(menu.getByText(alice.email)).toBeVisible();
    await expect(menu.getByText("Sign out")).toHaveCount(0);
  });

  test("shows the User's name and email in the sheet on a small screen, with no Sign out", async ({
    page,
  }) => {
    await page.setViewportSize(small);
    await page.goto(`${worker}/`);
    const sheet = page.getByRole("dialog");

    await open(
      page
        .locator("header")
        .getByRole("button", { name: `Account: ${alice.name}` }),
      sheet,
    );

    await expect(
      sheet.getByRole("heading", { name: alice.name }),
    ).toBeVisible();
    await expect(sheet.getByText(alice.email)).toBeVisible();
    await expect(sheet.getByText("Sign out")).toHaveCount(0);
  });

  test("marks its own entry current, leading to its `/`, and the other Apps' inert", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/workers`);
    const nav = apps(page);

    const own = nav.getByRole("link", { name: "Worker" });
    await expect(own).toHaveAttribute("aria-current", "page");
    await expect(own).toHaveAttribute("href", "/");

    for (const name of ["Home", "Account"]) {
      const entry = nav.getByRole("link", { name });
      await expect(entry).toHaveAttribute("aria-disabled", "true");
      await expect(entry).not.toHaveAttribute("href");
      await expect(entry).not.toHaveAttribute("aria-current");
    }

    // Hovered until it shows: a hover before the page hydrates does nothing.
    const tooltip = page.getByRole("tooltip");
    await expect(async () => {
      await page.mouse.move(0, 0);
      await nav.getByRole("listitem").filter({ hasText: "Home" }).hover();
      await expect(tooltip).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(tooltip).toHaveText("Not running in Isolation");

    await own.click();
    await expect(page).toHaveURL(`${worker}/`);
  });

  test("shows a missing page inside the navigation and header", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    // Signed in first, so the response is the page's, not sign-in's.
    await page.goto(`${worker}/`);
    const response = await page.goto(`${worker}/nope`);

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(apps(page)).toBeVisible();
    await expect(
      page.locator("header").getByRole("button", { name: alice.name }),
    ).toBeVisible();
  });

  test("lets nothing frame any of its responses, sign-in's included", async ({
    page,
  }) => {
    const responses = served(page);

    // Signs in on the way: the page, `/auth/login` and `/auth/callback`.
    await page.goto(`${worker}/`);
    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    // A data request, once the page has hydrated and navigates client-side.
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: "Alice Chen" }).click();
    await expect(
      page.getByRole("heading", { name: "Alice Chen" }),
    ).toBeVisible();
    await page.goto(`${worker}/nope`);

    const paths = responses.map((response) => new URL(response.url()).pathname);
    expect(paths).toEqual(
      expect.arrayContaining(["/", "/auth/login", "/auth/callback", "/nope"]),
    );
    expect(paths.some((path) => path.endsWith(".data"))).toBe(true);
    for (const response of responses) {
      expect(
        response.headers()["content-security-policy"],
        response.url(),
      ).toBe("frame-ancestors 'none'");
    }
  });

  test("refuses to be framed, even by the Shell", async ({ page }) => {
    // Signed in at the top level first, so the frame asks for the page itself.
    await page.goto(`${worker}/`);
    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await page.route(`${urls.shell}/elsewhere`, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<iframe src="${worker}/"></iframe>`,
      }),
    );

    await page.goto(`${urls.shell}/elsewhere`);

    await expect.poll(() => frameUrl(page, worker)).toBeUndefined();
  });
});
