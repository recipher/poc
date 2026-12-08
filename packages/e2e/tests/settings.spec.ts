import { databaseConnection } from "@poc/auth/core/connection";
import type { FrameLocator, Page } from "@playwright/test";

import { isolatedSettingsUrl, urls } from "../playwright.config";
import { clients, stubUrl } from "../stub/config.ts";
import { appIn, apps, bridged, frameUrl, open } from "./frames";
import { expect, test, user } from "./test";

const alice = user("alice");
const large = { width: 1280, height: 800 };
const small = { width: 390, height: 844 };

// The system's theme, so the Shell's toggle starts on light.
test.use({ colorScheme: "light" });

/** Settings' tabs, in the page or frame showing it. */
function tabs(page: Page | FrameLocator) {
  return page.getByRole("navigation", { name: "Settings" });
}

/** My Information, as any page or frame shows it, with alice's details. */
async function expectMyInformation(page: Page | FrameLocator) {
  const info = page.getByRole("region", { name: "My Information" });
  await expect(
    info.getByRole("heading", { name: "My Information" }),
  ).toBeVisible();
  await expect(info.getByText(alice.name, { exact: true })).toBeVisible();
  await expect(info.getByText(alice.email, { exact: true })).toBeVisible();
  await expect(
    tabs(page).getByRole("link", { name: "My Information" }),
  ).toHaveAttribute("aria-current", "page");
}

test.describe("Settings in the Shell", () => {
  test("opens on My Information from the user menu, titled Settings, with nothing in the sidebar selected", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Settings" }).click();

    await expect(page).toHaveURL(`${urls.shell}/settings/info`);
    await expectMyInformation(appIn(page));
    await expect(page).toHaveTitle("Settings");
    await expect(
      apps(page).getByRole("link", { name: "Settings" }),
    ).toHaveCount(0);
    for (const link of await apps(page).getByRole("link").all()) {
      await expect(link).not.toHaveAttribute("aria-current");
    }
  });

  test("opens from the small screens' sheet too", async ({ page }) => {
    await page.setViewportSize(small);
    await page.goto(`${urls.shell}/home`);
    await expect(appIn(page).getByTestId("user")).toHaveText(alice.name);
    const sheet = page.getByRole("dialog");

    await open(
      page
        .locator("header")
        .getByRole("button", { name: `Account: ${alice.name}` }),
      sheet,
    );
    await sheet.getByRole("link", { name: "Settings" }).click();

    await expect(page).toHaveURL(`${urls.shell}/settings/info`);
    await expectMyInformation(appIn(page));
    await expect(sheet).toBeHidden();
  });

  test("keeps each tab at its own address, across a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/settings/info`);
    await expectMyInformation(appIn(page));

    await tabs(appIn(page)).getByRole("link", { name: "Password" }).click();

    await expect(page).toHaveURL(`${urls.shell}/settings/password`);
    await expect(
      appIn(page).getByRole("heading", { name: "Password" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      tabs(appIn(page)).getByRole("link", { name: "Password" }),
    ).toHaveAttribute("aria-current", "page");
    await expect
      .poll(() => frameUrl(page, urls.settings))
      .toBe(`${urls.settings}/password`);
  });

  test("follows the Shell's theme", async ({ page }) => {
    await page.goto(`${urls.shell}/settings`);
    const app = appIn(page);
    await expectMyInformation(app);
    await expect(app.locator("html")).not.toHaveClass(/\bdark\b/);

    await expect(async () => {
      await page
        .locator("header")
        .getByRole("button", { name: "Switch to dark theme" })
        .click({ timeout: 1000 });
      await expect(app.locator("html")).toHaveClass(/\bdark\b/, {
        timeout: 1000,
      });
    }).toPass();
  });

  test("shows itself inside the Shell at its Own URL", async ({ page }) => {
    await page.goto(`${urls.settings}/`);

    await expectMyInformation(bridged(page).app);
    await expect(page).toHaveURL(`${urls.settings}/info`);
  });
});

test.describe("the Password tab", () => {
  // Bob, whom no other test here asks a link for: the wait is per User, in
  // Settings' e2e database, which every run makes afresh.
  test.use({ user: "bob" });
  const bob = user("bob");

  test("asks Auth0 to email a link to set a new password, then waits, across a reload", async ({
    page,
    request,
  }) => {
    await page.goto(`${urls.shell}/settings/password`);
    const app = appIn(page);
    const sendLink = app.getByRole("button", { name: "Send link" });
    await expect(
      app.getByText(
        `We'll email a link to set a new password to ${bob.email}.`,
      ),
    ).toBeVisible();

    await sendLink.click();

    await expect(app.getByText("Sent: check your email")).toBeVisible();
    await expect(sendLink).toBeDisabled();
    const asked = await request.get(`${stubUrl}/__test/password-emails`);
    expect(await asked.json()).toContainEqual({
      client_id: clients.settings.clientId,
      email: bob.email,
      connection: databaseConnection,
    });

    await page.reload();
    await expect(appIn(page).getByText("Sent: check your email")).toBeVisible();
    await expect(
      appIn(page).getByRole("button", { name: "Send link" }),
    ).toBeDisabled();
  });
});

test.describe("Settings in Isolation", () => {
  test("shows My Information itself, inside the navigation and header, not a Bridge", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    const response = await page.goto(`${isolatedSettingsUrl}/`);

    await expectMyInformation(page);
    await expect(page).toHaveURL(`${isolatedSettingsUrl}/info`);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(apps(page)).toBeVisible();
    expect(response?.headers()["content-security-policy"]).toBe(
      "frame-ancestors 'none'",
    );
  });

  test("leads the user menu's Settings to its own `/`", async ({ page }) => {
    await page.setViewportSize(large);
    await page.goto(`${isolatedSettingsUrl}/password`);
    await expect(page.getByRole("heading", { name: "Password" })).toBeVisible();
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Settings" }).click();

    await expect(page).toHaveURL(`${isolatedSettingsUrl}/info`);
    await expectMyInformation(page);
  });
});
