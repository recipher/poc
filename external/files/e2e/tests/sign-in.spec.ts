import { filesUrl, stubUrl, users } from "../config.ts";
import { expect, open, test } from "../test.ts";

test("an Administrator, as FGA says, signs in and sees Files, empty", async ({
  page,
}) => {
  await page.goto(filesUrl);

  await expect(
    page.getByRole("heading", { level: 1, name: "Files" }),
  ).toBeVisible();
  await expect(page.getByText("No transfers yet.")).toBeVisible();
  // In Isolation, Files draws the header itself, with the User's name, and
  // the sidebar.
  await expect(page.getByText(users.alice.name)).toBeVisible();
  const sidebar = page.getByRole("navigation", { name: "Apps" });
  await expect(sidebar.getByRole("link", { name: "Files" })).toBeVisible();
});

test("an Administrator signs out, back to the stub's sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, filesUrl);

  const menu = page.getByRole("menu");
  await expect(async () => {
    await page
      .locator("header")
      .getByRole("button", { name: users.alice.name })
      .click();
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  await menu.getByRole("menuitem", { name: "Sign out" }).click();

  // Signed out of the stub too: Files' own `/` asks to sign in again.
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
});

test.describe("a Worker, who may not use Files yet", () => {
  test.use({ user: "will" });

  test("is refused", async ({ page }) => {
    await page.goto(filesUrl);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      page.getByText("You don’t have access to this in Files."),
    ).toBeVisible();
    await expect(page.getByText("No transfers yet.")).toHaveCount(0);
  });
});
