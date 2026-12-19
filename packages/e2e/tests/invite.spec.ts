import { randomBytes } from "node:crypto";

import type { FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn, bridged } from "./frames";
import { expect, test, user } from "./test";

// An Administrator invites someone from the Invite page, beside the list of
// Users: Access creates the User through the stub's fake Management API,
// with a password that's never shown, and shows a password-change ticket's
// link to copy.

const alice = user("alice");

/**
 * Someone new, unique to the test. Never signed in, they come after the
 * stub's Members, and their name holds neither "member" nor "okafor", so
 * the list's own specs, which count rows on the first page and in
 * searches, never see them.
 */
function newcomer() {
  const id = randomBytes(4).toString("hex");
  return { name: `Zara Newcomer ${id}`, email: `zara.${id}@example.com` };
}

/** The list of Users, an item per User. */
function rows(app: FrameLocator) {
  return app
    .getByRole("region", { name: "Users", exact: true })
    .getByRole("listitem");
}

/**
 * Opens the Invite page from the list's header, keeping the list's search,
 * and fills it in.
 */
async function invite(page: Page, someone: { name: string; email: string }) {
  await page.goto(`${urls.shell}/access?q=zara`);
  const app = appIn(page);
  await app.getByRole("link", { name: "Invite user", exact: true }).click();
  await expect(page).toHaveURL(`${urls.shell}/access/users/new?q=zara`);
  const pane = app.getByRole("region", { name: "Selected User" });
  await expect(
    pane.getByRole("heading", { name: "Invite a User" }),
  ).toBeVisible();
  await pane.getByRole("textbox", { name: "Email" }).fill(someone.email);
  await pane.getByRole("textbox", { name: "Name" }).fill(someone.name);
  await pane.getByRole("button", { name: "Invite", exact: true }).click();
  return { app, pane };
}

test.describe("inviting a User", () => {
  test("gives a link to set a password, then selects the new User, who is in the list", async ({
    page,
  }) => {
    const someone = newcomer();
    const { app, pane } = await invite(page, someone);

    const link = pane.getByRole("textbox", { name: "Invite link" });
    await expect(link).toHaveValue(
      new RegExp(`^${stubUrl}/lo/reset\\?ticket=\\w+`),
    );
    await expect(pane).toContainText(someone.email);
    await expect(pane.getByRole("button", { name: "Copy link" })).toBeVisible();

    await pane.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL(
      new RegExp(`^${urls.shell}/access/users/(?!new\\b)[^/?#]+\\?q=zara$`),
    );
    await expect(
      app
        .getByRole("region", { name: "Selected User" })
        .getByRole("heading", { name: someone.name }),
    ).toBeVisible();
    await expect(page).toHaveTitle(someone.name);

    await app
      .getByRole("searchbox", { name: "Search Users" })
      .fill(someone.email);

    await expect(rows(app).filter({ hasText: someone.name })).toContainText(
      someone.email,
    );
  });

  test("of an email that already exists says so, and creates nothing", async ({
    page,
  }) => {
    const { app, pane } = await invite(page, {
      name: "Another Alice",
      email: alice.email,
    });

    // Said inline by the Email, in place of its hint, not in a toast.
    const email = pane.getByRole("textbox", { name: "Email" });
    await expect(email).toHaveAccessibleDescription(
      "A User with that email already exists.",
    );
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(
      pane.getByRole("textbox", { name: "Invite link" }),
    ).toHaveCount(0);

    await page.goto(
      `${urls.shell}/access?q=${encodeURIComponent(alice.email)}`,
    );
    await expect(rows(app).filter({ hasText: alice.email })).toHaveCount(1);
    await expect(rows(app).filter({ hasText: "Another Alice" })).toHaveCount(0);
  });
});

test.describe("a User who isn't an Administrator", () => {
  test.use({ user: "bob" });

  test("can't invite: Access's API answers 403", async ({ page }) => {
    await page.goto(`${urls.access}/`);
    await expect(
      bridged(page).core.getByText("Not found", { exact: true }),
    ).toBeVisible();
    const someone = newcomer();

    const status = await page.evaluate(
      async (body) =>
        (
          await fetch("/api/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status,
      someone,
    );

    expect(status).toBe(403);
  });
});
