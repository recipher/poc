import type { Browser, FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn, bridged } from "./frames";
import { expect, signInAtStub, test, user } from "./test";

// An Administrator blocks and unblocks a User from the User's page, through
// Access's `/api/*` and the stub's fake Management API, whose blocked Users
// the stub refuses to sign in. The User blocked is carol, whom no other spec
// signs in, so blocking her can't break the rest of the suite when it runs
// in parallel.

const alice = user("alice");
const carol = user("carol");

/** The Blocked badge in the User's header, there only while they're blocked. */
function blockedBadge(app: FrameLocator) {
  return app
    .getByRole("region", { name: "Selected User" })
    .locator("header")
    .getByText("Blocked", { exact: true });
}

/** Opens `id`'s page in Access in the Shell, beside a search for them. */
async function openUser(page: Page, id: string, name: string) {
  await page.goto(`${urls.shell}/access/users/${id}?q=${id}`);
  const app = appIn(page);
  await expect(app.getByRole("heading", { name })).toBeVisible();
  await expect(listed(app, name)).toBeVisible();
  return app;
}

/** `name`'s entry in the list beside the User's page. */
function listed(app: FrameLocator, name: string) {
  return app
    .getByRole("region", { name: "Users", exact: true })
    .getByRole("listitem")
    .filter({ hasText: name });
}

/**
 * Tries to sign carol in to the Shell in a browser context of her own, as
 * she would after a block, with a fresh stub session, which still checks
 * whether she's blocked.
 */
async function signInAsCarol(browser: Browser) {
  const context = await browser.newContext();
  await signInAtStub(context, "carol");
  const page = await context.newPage();
  await page.goto(`${urls.shell}/home`);
  return { context, page };
}

test.describe("blocking a User", () => {
  test.describe.configure({ mode: "serial" });

  test("alice blocks carol, her page and the list show it, and she can't sign in", async ({
    page,
    browser,
  }) => {
    const app = await openUser(page, "carol", carol.name);
    await expect(blockedBadge(app)).toHaveCount(0);
    // Once her Permissions tab has loaded, whose "Loading permissions…" is a
    // status too, as the toast is.
    await expect(
      app.getByRole("region", { name: "Operations teams" }),
    ).toBeVisible();

    await app.getByRole("button", { name: "Block" }).click();
    const confirmation = app.getByRole("dialog", {
      name: `Block ${carol.name}?`,
    });
    await expect(
      confirmation.getByText(
        "A block takes effect at their next sign-in, within an hour. Their current Session continues until then.",
      ),
    ).toBeVisible();
    await confirmation.getByRole("button", { name: "Block" }).click();

    await expect(confirmation).toBeHidden();
    // The toast shows in Access's own frame, not the Shell's.
    await expect(app.getByRole("status")).toHaveText(`Blocked ${carol.name}`);
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(blockedBadge(app)).toBeVisible();
    await expect(app.getByRole("button", { name: "Unblock" })).toBeVisible();

    // The list beside her shows it at once, though Auth0's search, which the
    // list comes from, hears of the block only a moment later.
    await expect(listed(app, carol.name)).toContainText("Blocked");

    const { context, page: carols } = await signInAsCarol(browser);
    await expect(
      carols.getByRole("heading", { name: "Couldn't sign in" }),
    ).toBeVisible();
    await expect(carols.locator("header")).toHaveCount(0);
    await context.close();
  });

  test("alice unblocks carol, and she can sign in again", async ({
    page,
    browser,
  }) => {
    const app = await openUser(page, "carol", carol.name);
    await expect(blockedBadge(app)).toBeVisible();

    await app.getByRole("button", { name: "Unblock" }).click();

    await expect(blockedBadge(app)).toHaveCount(0);
    await expect(app.getByRole("button", { name: "Block" })).toBeVisible();
    await expect(listed(app, carol.name)).not.toContainText("Blocked");

    const { context, page: carols } = await signInAsCarol(browser);
    await expect(carols.locator("header")).toContainText(carol.name);
    await context.close();
  });
});

test.describe("blocking yourself", () => {
  test("Block on your own page says you can't", async ({ page }) => {
    const app = await openUser(page, "alice", alice.name);

    await app.getByRole("button", { name: "Block" }).click();
    const dialog = app.getByRole("dialog", {
      name: `Can’t block ${alice.name}`,
    });
    await expect(dialog.getByText("You can't block yourself.")).toBeVisible();
    await expect(dialog.getByRole("button")).toHaveText(["Close"]);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await expect(blockedBadge(app)).toHaveCount(0);
  });

  test("Access's API answers 409", async ({ page }) => {
    // Access's Own URL signs alice in to Access at the top level.
    await page.goto(`${urls.access}/users/alice`);
    await expect(
      bridged(page).app.getByRole("heading", { name: alice.name }),
    ).toBeVisible();

    const response = await page.evaluate(async () => {
      const response = await fetch("/api/users/alice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blocked: true }),
      });
      return { status: response.status, body: await response.json() };
    });

    expect(response).toEqual({
      status: 409,
      body: { error: "You can't block yourself." },
    });
    // Still not blocked.
    const app = await openUser(page, "alice", alice.name);
    await expect(blockedBadge(app)).toHaveCount(0);
  });
});

test.describe("a User who isn't an Administrator", () => {
  test.use({ user: "bob" });

  test("can't block anyone through Access's API", async ({ page }) => {
    // Access's Own URL signs bob in to Access at the top level, before the
    // Shell says not found.
    await page.goto(`${urls.access}/`);
    await expect(
      bridged(page).core.getByText("Not found", { exact: true }),
    ).toBeVisible();

    const status = await page.evaluate(
      async () =>
        (
          await fetch("/api/users/carol", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ blocked: true }),
          })
        ).status,
    );

    expect(status).toBe(403);
  });
});
