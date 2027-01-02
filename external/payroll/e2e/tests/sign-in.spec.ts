import { oldPayroll, payrollUrl, stubUrl, users } from "../config.ts";
import { expect, open, test } from "../test.ts";

test("an Administrator, as FGA says, signs in and lands on its page", async ({
  page,
}) => {
  await page.goto(payrollUrl);

  await expect(
    page.getByRole("heading", { level: 1, name: "Payroll" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "the current Payroll" }),
  ).toHaveAttribute("href", oldPayroll);
  // In Isolation, Payroll draws the header itself, with the User's name, and
  // the sidebar, with Payroll right after Account.
  await expect(page.getByText(users.alice.name)).toBeVisible();
  const sidebar = page.getByRole("navigation", { name: "Apps" });
  await expect(sidebar.getByRole("link", { name: "Payroll" })).toBeVisible();
});

test("an Administrator signs out, back to the stub's sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${payrollUrl}/`);

  const menu = page.getByRole("menu");
  await expect(async () => {
    await page
      .locator("header")
      .getByRole("button", { name: users.alice.name })
      .click();
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  await menu.getByRole("menuitem", { name: "Sign out" }).click();

  // Signed out of the stub too: Payroll's own `/` asks to sign in again.
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
});

test.describe("a Payroll manager, who views it", () => {
  test.use({ user: "paula" });

  test("sees Payroll's page too", async ({ page }) => {
    await page.goto(`${payrollUrl}/`);

    await expect(
      page.getByText(/^Payroll is still being built here/),
    ).toBeVisible();
  });
});

test.describe("a Worker, who doesn't", () => {
  test.use({ user: "will" });

  test("is refused", async ({ page }) => {
    await page.goto(`${payrollUrl}/`);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      page.getByText("You don’t have access to this in Payroll."),
    ).toBeVisible();
    await expect(
      page.getByText(/^Payroll is still being built here/),
    ).toHaveCount(0);
  });
});
