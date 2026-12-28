import { entitiesUrl, stubUrl, users } from "../config.ts";
import { expect, open, test } from "../test.ts";

test("an Administrator, as FGA says, signs in and sees the Legal Entities", async ({
  page,
}) => {
  await page.goto(entitiesUrl);

  // `/` opens at the one live section.
  await expect(page).toHaveURL(`${entitiesUrl}/entities`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Legal Entities" }),
  ).toBeVisible();
  const strip = page.getByRole("navigation", { name: "Sections" });
  await expect(strip.getByRole("link")).toHaveText([
    "Legal Entities",
    "Payroll Providers",
    "Milestones",
    "Schedules",
    "Settings",
    "Operations Teams",
  ]);
  await expect(page.getByText("Select a legal entity")).toBeVisible();
  // In Isolation, Entities draws the header itself, with the User's name.
  await expect(page.getByText(users.alice.name)).toBeVisible();
});

test("an Administrator signs out, back to the stub's sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/entities`);

  const menu = page.getByRole("menu");
  await expect(async () => {
    await page
      .locator("header")
      .getByRole("button", { name: users.alice.name })
      .click();
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  await menu.getByRole("menuitem", { name: "Sign out" }).click();

  // Signed out of the stub too: Entities' own `/` asks to sign in again.
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
});

test.describe("anyone FGA says isn't an Administrator", () => {
  test.use({ user: "bob" });

  test("is refused", async ({ page }) => {
    await page.goto(`${entitiesUrl}/entities`);

    await expect(
      page.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    await expect(
      page.getByText("You don’t have access to this in Entities."),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Legal Entities" }),
    ).toHaveCount(0);
  });
});
