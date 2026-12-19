import type { BrowserContext, FrameLocator, Page } from "@playwright/test";

import { isolatedWorkerUrl as worker, urls } from "../playwright.config";
import { appIn, apps, bridged } from "./frames";
import { expect, test, user } from "./test";

const alice = user("alice");
const year = 60 * 60 * 24 * 365;

// The system's theme, unless a test says otherwise.
test.use({ colorScheme: "light" });

/** The theme toggle in the header of the page, or of a Bridged Shell. */
function toggle(page: Page | FrameLocator, to: "dark" | "light") {
  return page
    .locator("header")
    .getByRole("button", { name: `Switch to ${to} theme` });
}

/**
 * Clicks the toggle to switch to `to` until it has: a click that lands
 * before the page hydrates does nothing. A click that worked after an
 * attempt gave up still counts, since the button it needs is gone.
 */
async function switchTo(page: Page | FrameLocator, to: "dark" | "light") {
  const back = to === "dark" ? "light" : "dark";
  await expect(toggle(page, to)).toBeVisible();
  await expect(async () => {
    if (await toggle(page, back).isVisible()) return;
    await toggle(page, to).click({ timeout: 1000 });
    await expect(toggle(page, back)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

/**
 * From now on, records `<html>`'s class once `<body>` first appears: after
 * the head script has run, before anything paints or hydrates.
 */
async function recordFirstPaint(page: Page) {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      (window as { firstPaint?: string }).firstPaint =
        document.documentElement.className;
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  return () =>
    page.evaluate(() => (window as { firstPaint?: string }).firstPaint);
}

/** The HTML each top-level load of `url` gets from the server, from now on. */
function serverHtml(page: Page, url: string) {
  const bodies: Promise<string>[] = [];
  page.on("response", (response) => {
    if (
      response.request().resourceType() === "document" &&
      response.request().frame() === page.mainFrame() &&
      response.url() === url
    ) {
      bodies.push(response.text());
    }
  });
  return async () => (await Promise.all(bodies)).at(-1);
}

/** Every hydration warning or error the page logs, from now on. */
function hydrationWarnings(page: Page) {
  const messages: string[] = [];
  page.on("console", (message) => {
    if (/hydrat/i.test(message.text())) messages.push(message.text());
  });
  return messages;
}

const html = (page: Page | FrameLocator) => page.locator("html");

/** Forgets the theme chosen in the package at `url`, in its own cookie. */
function forgetChoice(context: BrowserContext, url: string) {
  return context.clearCookies({ name: "theme", domain: new URL(url).hostname });
}

test.describe("the theme toggle in the Shell", () => {
  test("switches the Shell to dark and back, saying what it will do", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await expect(html(page)).not.toHaveClass(/\bdark\b/);

    await switchTo(page, "dark");
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(html(page)).toHaveCSS("color-scheme", "dark");

    await switchTo(page, "light");
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await expect(html(page)).toHaveCSS("color-scheme", "light");
  });

  test("shows a tooltip saying what it will do", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    const tooltip = page.getByRole("tooltip");
    await expect(async () => {
      await page.mouse.move(0, 0);
      await toggle(page, "dark").hover();
      await expect(tooltip).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(tooltip).toHaveText("Switch to dark theme");
  });

  test("stores the choice in the Shell's own cookie for a year", async ({
    page,
    context,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const before = Date.now() / 1000;

    await switchTo(page, "dark");

    const cookie = (await context.cookies(urls.shell)).find(
      ({ name }) => name === "theme",
    );
    expect(cookie).toMatchObject({
      value: "dark",
      // Host-only: no leading dot.
      domain: new URL(urls.shell).hostname,
      path: "/",
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    });
    expect(cookie?.expires).toBeGreaterThan(before + year - 60);
    expect(cookie?.expires).toBeLessThan(before + year + 60);
  });

  test("keeps the choice across a reload, painting it before hydration", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    await switchTo(page, "dark");
    const firstPaint = await recordFirstPaint(page);
    const server = serverHtml(page, `${urls.shell}/home`);
    const warnings = hydrationWarnings(page);

    await page.reload();

    expect(await firstPaint()).toMatch(/\bdark\b/);
    expect(await server()).toContain('aria-label="Switch to light theme"');
    await expect(toggle(page, "light")).toBeVisible();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    expect(warnings).toEqual([]);
  });

  test("a tab catches up with a choice made in another when looked at again", async ({
    page,
    context,
  }) => {
    await page.goto(`${urls.shell}/home`);
    await expect(toggle(page, "dark")).toBeVisible();
    const other = await context.newPage();
    await other.goto(`${urls.shell}/home`);

    await switchTo(other, "dark");
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );

    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(toggle(page, "light")).toBeVisible();
  });
});

test.describe("the App in the Shell's frame", () => {
  test("follows the toggle in the Shell both ways", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);
    const app = appIn(page);
    await expect(app.getByTestId("user")).toHaveText(alice.name);
    await expect(html(app)).not.toHaveClass(/\bdark\b/);

    await switchTo(page, "dark");
    await expect(html(app)).toHaveClass(/\bdark\b/);
    await expect(html(app)).toHaveCSS("color-scheme", "dark");

    await switchTo(page, "light");
    await expect(html(app)).not.toHaveClass(/\bdark\b/);
    await expect(html(app)).toHaveCSS("color-scheme", "light");
  });

  test("opens in the chosen theme when switching Apps, and on Back", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await switchTo(page, "dark");

    // The Worker has never been told, so its own cookie holds no choice: only
    // the Shell's message makes it dark.
    await apps(page).getByRole("link", { name: "Worker" }).click();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);

    await page.goBack();
    await expect(page).toHaveURL(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);
  });

  test("opens in the chosen theme on Forward", async ({ page, context }) => {
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await switchTo(page, "dark");
    await apps(page).getByRole("link", { name: "Worker" }).click();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);
    await page.goBack();
    await expect(page).toHaveURL(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);

    // Only the Shell's message can make the Worker dark again.
    await forgetChoice(context, urls.worker);
    await page.goForward();
    await expect(page).toHaveURL(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);
  });

  test("opens in the chosen theme on a click on the current App", async ({
    page,
    context,
  }) => {
    await page.goto(`${urls.shell}/worker`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await switchTo(page, "dark");
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);

    // Only the Shell's message can make the Worker dark again.
    await forgetChoice(context, urls.worker);
    const replaced = page.waitForEvent(
      "framenavigated",
      (frame) => frame.parentFrame() === page.mainFrame(),
    );
    await apps(page).getByRole("link", { name: "Worker" }).click();
    await replaced;
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);
  });
});

test.describe("Access, the Next.js App, in the Shell's frame", () => {
  test("follows the toggle in the Shell both ways", async ({ page }) => {
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);
    await expect(
      app.getByRole("heading", { level: 1, name: "Access" }),
    ).toBeVisible();
    // Access has hydrated once it has reported its Location.
    await expect(page).toHaveTitle("Users");
    await expect(html(app)).not.toHaveClass(/\bdark\b/);

    await switchTo(page, "dark");
    await expect(html(app)).toHaveClass(/\bdark\b/);
    await expect(html(app)).toHaveCSS("color-scheme", "dark");

    await switchTo(page, "light");
    await expect(html(app)).not.toHaveClass(/\bdark\b/);
    await expect(html(app)).toHaveCSS("color-scheme", "light");
  });

  test("opens in the chosen theme when switching to it", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    await switchTo(page, "dark");

    // Access has never been told, so only the Shell's message makes it dark.
    await apps(page).getByRole("link", { name: "Access" }).click();
    await expect(page).toHaveURL(`${urls.shell}/access`);
    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Access" }),
    ).toBeVisible();
    await expect(html(appIn(page))).toHaveClass(/\bdark\b/);
  });
});

test.describe("the toggle in a Bridged Shell", () => {
  test("switches the Bridged Shell and its App both ways", async ({ page }) => {
    await page.goto(`${urls.worker}/`);
    const { core, app } = bridged(page);
    await expect(
      app.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(html(core)).not.toHaveClass(/\bdark\b/);

    await switchTo(core, "dark");
    await expect(html(core)).toHaveClass(/\bdark\b/);
    await expect(html(app)).toHaveClass(/\bdark\b/);

    await switchTo(core, "light");
    await expect(html(core)).not.toHaveClass(/\bdark\b/);
    await expect(html(app)).not.toHaveClass(/\bdark\b/);
  });
});

test.describe("with no choice", () => {
  test.use({ colorScheme: "dark" });

  test("the Shell follows the system, and its changes", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(toggle(page, "light")).toBeVisible();

    await page.emulateMedia({ colorScheme: "light" });
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
    await expect(toggle(page, "dark")).toBeVisible();

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(page)).toHaveClass(/\bdark\b/);
  });

  test("the App frame shows the system's theme on load", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    await expect(appIn(page).locator("html")).toHaveClass(/\bdark\b/);
  });

  test("the App frame follows the system's changes through the Shell", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const app = appIn(page);
    await expect(app.getByTestId("user")).toHaveText(alice.name);
    await expect(html(app)).toHaveClass(/\bdark\b/);

    await page.emulateMedia({ colorScheme: "light" });
    await expect(html(app)).not.toHaveClass(/\bdark\b/);

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html(app)).toHaveClass(/\bdark\b/);
  });
});

test.describe("the theme toggle in the Isolated Worker", () => {
  test("switches the Worker by itself and keeps the choice across a reload", async ({
    page,
  }) => {
    await page.goto(`${worker}/`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();

    await switchTo(page, "dark");
    await expect(html(page)).toHaveClass(/\bdark\b/);
    const firstPaint = await recordFirstPaint(page);
    const server = serverHtml(page, `${worker}/`);
    const warnings = hydrationWarnings(page);

    await page.reload();

    expect(await firstPaint()).toMatch(/\bdark\b/);
    expect(await server()).toContain('aria-label="Switch to light theme"');
    await expect(toggle(page, "light")).toBeVisible();
    expect(warnings).toEqual([]);

    await switchTo(page, "light");
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
  });
});
