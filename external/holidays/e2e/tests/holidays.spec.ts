import { holidaysUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

/** The United Kingdom's 2026, which the global setup Synced. */
const ukUrl = `${holidaysUrl}/countries/gb/2026`;

test("an Administrator adds a Holiday", async ({ page }) => {
  await open(page, ukUrl);
  await page.getByRole("link", { name: "Add" }).click();

  await page.getByLabel("Name").fill("Company Away Day");
  // Its calendar offers only 2026, so the month list gets to the day.
  await page.getByLabel("Date", { exact: true }).click();
  const calendar = page.locator("[data-slot=calendar]");
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption("8");
  await calendar.locator('[data-day="2026-09-14"] button').click();
  await expect(page.getByLabel("Date", { exact: true })).toHaveText(
    "14 Sep 2026",
  );
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Added Company Away Day")).toBeVisible();
  const holiday = page.getByRole("article", { name: "Company Away Day" });
  await expect(
    holiday.getByRole("list", { name: "Badges" }).getByText("Added by hand"),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Holidays", exact: true })
      .getByRole("link", { name: /Company Away Day/ }),
  ).toBeVisible();
});

test("an Administrator corrects a Synced Holiday, Removes it, then restores it", async ({
  page,
}) => {
  await open(page, ukUrl);
  await page
    .getByRole("region", { name: "Holidays", exact: true })
    .getByRole("link", { name: /Royal Wedding/ })
    .click();

  // Editing it makes it Corrected, which the form says first.
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(
    page.getByText("Saving a change makes this Holiday Corrected"),
  ).toBeVisible();
  await page.getByLabel("Name").fill("Royal Wedding Day");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByText("Saved Royal Wedding Day")).toBeVisible();
  const holiday = page.getByRole("article", { name: "Royal Wedding Day" });
  await expect(
    holiday.getByRole("list", { name: "Badges" }).getByText("Corrected"),
  ).toBeVisible();
  await expect(holiday).toContainText("HolidayAPI: Royal Wedding");

  // Its Changes tab shows the edit, by alice, that Corrected it.
  await holiday.getByRole("link", { name: "Changes" }).click();
  const edit = holiday
    .getByRole("list", { name: "Changes" })
    .getByRole("listitem")
    .first();
  await expect(edit).toContainText("Alice Martin");
  await expect(edit).toContainText("Royal Wedding → Royal Wedding Day");
  await expect(edit).toContainText("Corrected");

  // Removed, it can only be restored.
  await holiday.getByRole("button", { name: "Remove" }).click();
  const remove = page.getByRole("dialog", {
    name: "Remove Royal Wedding Day?",
  });
  await remove.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Removed Royal Wedding Day")).toBeVisible();
  await expect(
    holiday.getByRole("list", { name: "Badges" }).getByText("Removed"),
  ).toBeVisible();
  await expect(holiday.getByRole("link", { name: "Edit" })).toHaveCount(0);

  // Restoring hands it back to Sync, undoing the edit, so it asks first.
  await holiday.getByRole("button", { name: "Restore" }).click();
  const restore = page.getByRole("dialog", {
    name: "Restore Royal Wedding Day?",
  });
  await expect(restore).toContainText(
    "Name: Royal Wedding Day → Royal Wedding",
  );
  await restore.getByRole("button", { name: "Restore" }).click();

  await expect(page.getByText("Restored Royal Wedding Day")).toBeVisible();
  const restored = page.getByRole("article", { name: "Royal Wedding" });
  await expect(restored.getByRole("list", { name: "Badges" })).toHaveCount(0);
  await expect(restored.getByRole("link", { name: "Edit" })).toBeVisible();
});
