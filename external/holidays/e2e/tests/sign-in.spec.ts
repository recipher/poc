import { holidaysUrl } from "../config.ts";
import { expect, test } from "../test.ts";

test("an Administrator, as FGA says, signs in and sees the Countries", async ({
  page,
}) => {
  await page.goto(holidaysUrl);

  const countries = page.getByRole("region", {
    name: "Countries",
    exact: true,
  });
  await expect(
    countries.getByRole("searchbox", { name: "Search countries" }),
  ).toBeVisible();
  await expect(
    countries.getByRole("link", { name: "Afghanistan" }),
  ).toBeVisible();
  // In Isolation, Holidays draws the header itself, with the User's name.
  await expect(page.getByText("Alice Martin")).toBeVisible();
});

test.describe("anyone FGA says isn't an Administrator", () => {
  test.use({ user: "bob" });

  test("is refused", async ({ page }) => {
    await page.goto(holidaysUrl);

    await expect(
      page.getByText("Only Administrators can use Holidays."),
    ).toBeVisible();
    await expect(
      page.getByRole("searchbox", { name: "Search countries" }),
    ).toHaveCount(0);
  });
});
