import type { Browser, FrameLocator } from "@playwright/test";

import { urls } from "../playwright.config";
import { canView, revokeAdministrator } from "./fga.ts";
import { appIn, bridged } from "./frames";
import { expect, signInAtStub, test, user } from "./test";

// An Administrator makes another User an Administrator on their Permissions
// tab, and removes them, through Access's `/api/*`, which writes the tuple
// in the local OpenFGA's e2e store (ADR 0034). alice makes bob one, bob
// sees Access, and she removes him. Other specs count on bob not being one,
// so the window is kept short, and bob is removed even if a step fails.

const alice = user("alice");
const bob = user("bob");

/** The Administrator switch on the User's Permissions tab. */
function administratorSwitch(app: FrameLocator) {
  return app.getByRole("switch", { name: "Administrator" });
}

/** The Administrator badge in the User's header. */
function administratorBadge(app: FrameLocator) {
  return app
    .getByRole("region", { name: "Selected User" })
    .locator("header")
    .getByText("Administrator", { exact: true });
}

/**
 * Opens Access in the Shell as bob, in a browser context of his own. The
 * Shell signs in as alice, since its navigation still reads the stub's
 * roles, and then the stub's session becomes bob's, so Access, which asks
 * FGA, signs in as bob.
 */
async function accessAsBob(browser: Browser) {
  const context = await browser.newContext();
  await signInAtStub(context, "alice");
  const page = await context.newPage();
  await page.goto(`${urls.shell}/home`);
  await expect(
    appIn(page).getByRole("heading", { name: "Home" }),
  ).toBeVisible();
  await signInAtStub(context, "bob");
  await page.goto(`${urls.shell}/access`);
  return { context, app: appIn(page) };
}

test.describe("making an Administrator", () => {
  test.afterAll(async () => {
    await revokeAdministrator(bob.email);
  });

  test("alice makes bob an Administrator, bob sees Access, and she removes him", async ({
    page,
    browser,
  }) => {
    await page.goto(`${urls.shell}/access/users/bob`);
    const app = appIn(page);
    await expect(administratorSwitch(app)).not.toBeChecked();
    await expect(administratorBadge(app)).toHaveCount(0);

    await administratorSwitch(app).click();
    const making = app.getByRole("dialog", {
      name: `Make ${bob.name} an Administrator?`,
    });
    await making.getByRole("button", { name: "Make Administrator" }).click();

    await expect(making).toBeHidden();
    await expect(app.getByRole("status")).toHaveText(
      `Made ${bob.name} an Administrator`,
    );
    await expect(administratorSwitch(app)).toBeChecked();
    await expect(administratorBadge(app)).toBeVisible();
    expect(await canView(bob.email, "access")).toBe(true);

    const bobs = await accessAsBob(browser);
    await expect(bobs.app.getByTestId("user")).toHaveText(bob.name);
    await expect(
      bobs.app.getByRole("heading", { name: "Users" }),
    ).toBeVisible();
    await bobs.context.close();

    await administratorSwitch(app).click();
    const removing = app.getByRole("dialog", {
      name: `Remove ${bob.name} as an Administrator?`,
    });
    await removing.getByRole("button", { name: "Remove" }).click();

    await expect(removing).toBeHidden();
    await expect(
      app.getByText(`${bob.name} is no longer an Administrator`),
    ).toBeVisible();
    await expect(administratorSwitch(app)).not.toBeChecked();
    await expect(administratorBadge(app)).toHaveCount(0);
    expect(await canView(bob.email, "access")).toBe(false);
  });

  test("alice can't remove herself", async ({ page }) => {
    await page.goto(`${urls.shell}/access/users/alice`);
    const app = appIn(page);

    await expect(administratorSwitch(app)).toBeChecked();
    await expect(administratorSwitch(app)).toBeDisabled();
    await expect(
      app.getByText(
        "You can’t remove yourself as an Administrator. Ask another Administrator to.",
      ),
    ).toBeVisible();
    await expect(administratorBadge(app)).toBeVisible();

    // Access's Own URL signs alice in to Access at the top level.
    await page.goto(`${urls.access}/users/alice`);
    await expect(
      bridged(page).app.getByRole("heading", { name: alice.name }),
    ).toBeVisible();
    const response = await page.evaluate(async () => {
      const response = await fetch("/api/users/alice/permissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ administrator: false }),
      });
      return { status: response.status, body: await response.json() };
    });

    expect(response).toEqual({
      status: 409,
      body: {
        error:
          "You can't remove yourself as an Administrator. Ask another Administrator to.",
      },
    });
    expect(await canView(alice.email, "access")).toBe(true);
  });
});
