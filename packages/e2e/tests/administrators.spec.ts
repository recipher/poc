import type { Browser, FrameLocator } from "@playwright/test";

import { urls } from "../playwright.config";
import { canView, grantAdministrator, revokeAdministrator } from "./fga.ts";
import { appIn, bridged } from "./frames";
import { expect, signInAtStub, test, user } from "./test";

// An Administrator makes another User an Administrator on their Permissions
// tab, and removes them, through Access's `/api/*`, which writes the tuple
// in the local OpenFGA's e2e store (ADR 0034). alice makes hana one, hana
// sees Access, and she removes her. hana is this spec's alone: other specs
// run alongside, and FGA's check cache may say she's an Administrator for
// 10 s after she's removed. She's removed even if a step fails.

const alice = user("alice");
const hana = user("hana");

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

/** Opens Access in the Shell as hana, in a browser context of her own. */
async function accessAsHana(browser: Browser) {
  const context = await browser.newContext();
  await signInAtStub(context, "hana");
  const page = await context.newPage();
  await page.goto(`${urls.shell}/access`);
  return { context, app: appIn(page) };
}

test.describe("making an Administrator", () => {
  // Its own describe: tests run in parallel, and an afterAll runs in each
  // worker that ran one of its describe's tests, so beside another test it
  // would remove hana in the middle of this one.
  test.afterAll(async () => {
    await revokeAdministrator(hana.email);
  });

  test("alice makes hana an Administrator, hana sees Access, and she removes her", async ({
    page,
    browser,
  }) => {
    await page.goto(`${urls.shell}/access/users/hana`);
    const app = appIn(page);
    await expect(administratorSwitch(app)).not.toBeChecked();
    await expect(administratorBadge(app)).toHaveCount(0);

    await administratorSwitch(app).click();
    const making = app.getByRole("dialog", {
      name: `Make ${hana.name} an Administrator?`,
    });
    await making.getByRole("button", { name: "Make Administrator" }).click();

    await expect(making).toBeHidden();
    await expect(app.getByRole("status")).toHaveText(
      `Made ${hana.name} an Administrator`,
    );
    await expect(administratorSwitch(app)).toBeChecked();
    await expect(administratorBadge(app)).toBeVisible();
    expect(await canView(hana.email, "access")).toBe(true);

    const hanas = await accessAsHana(browser);
    await expect(hanas.app.getByTestId("user")).toHaveText(hana.name);
    await expect(
      hanas.app.getByRole("heading", { level: 1, name: "Access" }),
    ).toBeVisible();
    await hanas.context.close();

    await administratorSwitch(app).click();
    const removing = app.getByRole("dialog", {
      name: `Remove ${hana.name} as an Administrator?`,
    });
    await removing.getByRole("button", { name: "Remove" }).click();

    await expect(removing).toBeHidden();
    await expect(
      app.getByText(`${hana.name} is no longer an Administrator`),
    ).toBeVisible();
    await expect(administratorSwitch(app)).not.toBeChecked();
    await expect(administratorBadge(app)).toHaveCount(0);
    expect(await canView(hana.email, "access")).toBe(false);
  });
});

test.describe("removing oneself", () => {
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

// The Users list's All / Administrators filter, which reads FGA's
// Administrators and looks each email up in the stub's Management API. An
// email granted outside Access, with no User, is a throwaway one of this
// test's own, so no other spec sees it.
test.describe("the Administrators filter", () => {
  const userless = `no-user-yet-${Date.now()}@example.com`;

  test.afterAll(async () => {
    await revokeAdministrator(userless);
  });

  /** The list of Users, an item per User or email. */
  function rows(app: FrameLocator) {
    return app
      .getByRole("region", { name: "Users", exact: true })
      .getByRole("listitem");
  }

  test("shows alice, badged, and an email with no User yet, which alice removes", async ({
    page,
  }) => {
    await grantAdministrator(userless);
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);
    const filter = app.getByRole("group", { name: "Show" });
    await expect(filter.getByRole("link", { name: "All" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await filter.getByRole("link", { name: "Administrators" }).click();

    await expect(page).toHaveURL(`${urls.shell}/access?administrators=1`);
    const aliceRow = rows(app).filter({ hasText: alice.email });
    await expect(aliceRow).toContainText(alice.name);
    await expect(aliceRow).toContainText("Administrator");

    await app.getByRole("searchbox", { name: "Search Users" }).fill(userless);
    await expect(page).toHaveURL(
      `${urls.shell}/access?administrators=1&q=${encodeURIComponent(userless)}`,
    );
    await expect(rows(app)).toHaveCount(1);
    await expect(rows(app)).toHaveText(`${userless}No User yetRemove`);
    await expect(rows(app).getByRole("link")).toHaveCount(0);

    await rows(app)
      .getByRole("button", { name: `Remove ${userless}` })
      .click();
    const removing = app.getByRole("dialog", {
      name: `Remove ${userless} as an Administrator?`,
    });
    await removing.getByRole("button", { name: "Remove" }).click();

    await expect(removing).toBeHidden();
    await expect(app.getByRole("status")).toHaveText(
      `${userless} is no longer an Administrator`,
    );
    await expect(rows(app)).toHaveCount(0);
    await expect(app.getByText("No Administrators match")).toBeVisible();
  });
});
