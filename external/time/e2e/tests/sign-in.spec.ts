import { stubUrl, timeUrl, users } from "../config.ts";
import { expect, open, test } from "../test.ts";

test("an Administrator, as FGA says, signs in and sees Time", async ({
  page,
}) => {
  await page.goto(timeUrl);

  // alice owns a Worker, so lands on My time off, the first section.
  await expect(page).toHaveURL(`${timeUrl}/my-time-off`);
  await expect(
    page.getByRole("heading", { level: 1, name: "My time off" }),
  ).toBeVisible();
  // In Isolation, Time draws the header itself, with the User's name.
  await expect(page.getByText(users.alice.name)).toBeVisible();
});

test("an Administrator signs out, back to the stub's sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, timeUrl);

  const menu = page.getByRole("menu");
  await expect(async () => {
    await page
      .locator("header")
      .getByRole("button", { name: users.alice.name })
      .click();
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  await menu.getByRole("menuitem", { name: "Sign out" }).click();

  // Signed out of the stub too: Time's own `/` asks to sign in again.
  await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
  await expect(
    page.getByRole("heading", { name: "Sign in as…" }),
  ).toBeVisible();
});

// Neither may view Worker, so neither may view Time (ADR 0065): bob has no
// tuples, and paula is a Payroll manager, who may use Entities.
for (const user of ["bob", "paula"] as const) {
  test.describe(`${users[user].name}, whom FGA refuses`, () => {
    test.use({ user });

    test("is refused, with Worker's reason", async ({ page }) => {
      await page.goto(timeUrl);

      await expect(
        page.getByRole("heading", { name: "Not permitted" }),
      ).toBeVisible();
      await expect(
        page.getByText("There are no workers here for you to see."),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Workers" })).toHaveCount(
        0,
      );
    });
  });
}
