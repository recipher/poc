import { holidaysUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

test("an Administrator sets a Country's Working week", async ({ page }) => {
  await open(page, holidaysUrl);
  const sections = page.getByRole("navigation", { name: "Sections" });
  const sync = page.getByRole("link", { name: "Sync", exact: true });
  await expect(sync).toBeVisible();
  await sections.getByRole("link", { name: "Working weeks" }).click();

  // The seeded Countries, with no Sync here.
  const grid = page.getByRole("table", { name: "Working weeks" });
  await expect(
    grid.getByRole("button", { name: "Saudi Arabia, Sunday" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(sync).toHaveCount(0);

  // The United Arab Emirates starts at Monday to Friday, as added.
  const add = page.getByRole("form", { name: "Add a Country" });
  await add.getByRole("combobox", { name: "Country" }).click();
  await page.getByPlaceholder("Search by name or code").fill("AE");
  await page.getByRole("option", { name: "United Arab Emirates" }).click();
  await add.getByRole("button", { name: "Add Country" }).click();
  await expect(page.getByText("Added United Arab Emirates")).toBeVisible();

  const saturday = grid.getByRole("button", {
    name: "United Arab Emirates, Saturday",
  });
  await expect(saturday).toHaveAttribute("aria-pressed", "false");
  await saturday.click();
  await expect(
    page.getByText("Saturday is now a Working day in United Arab Emirates"),
  ).toBeVisible();

  // It was saved: loaded afresh, it's still ticked, and the address is as
  // it was.
  await expect(page).toHaveURL(`${holidaysUrl}/working-weeks`);
  await open(page, `${holidaysUrl}/working-weeks`);
  await expect(saturday).toHaveAttribute("aria-pressed", "true");

  await page
    .getByRole("navigation", { name: "Working weeks" })
    .getByRole("link", { name: "Changes" })
    .click();
  const changes = page
    .getByRole("list", { name: "Changes" })
    .getByRole("listitem");
  await expect(changes.nth(0)).toContainText("United Arab Emirates");
  await expect(changes.nth(0)).toContainText("Alice Martin");
  await expect(changes.nth(0)).toContainText("Mon–Fri → Mon–Sat");
  await expect(changes.nth(1)).toContainText("Added");

  // Removed, it leaves the grid, once the dialog has asked.
  await open(page, `${holidaysUrl}/working-weeks`);
  await grid
    .getByRole("button", { name: "Remove United Arab Emirates" })
    .click();
  await page
    .getByRole("dialog", { name: "Remove United Arab Emirates?" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByText("Removed United Arab Emirates")).toBeVisible();
  await expect(saturday).toHaveCount(0);
});
