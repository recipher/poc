import { entitiesUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

/** Northgate Payroll Services' seeded id, in Scotland. */
const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";

test("an Administrator adds a Closure once, works a Holiday and restores it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${entitiesUrl}/providers/${northgate}/holidays/2027`);
  const days = page.getByRole("list", { name: "Holidays" });
  const form = page.getByRole("form", { name: "Add a Closure" });
  const add = form.getByRole("button", { name: "Add Closure" });
  const pickChristmasEve = async () => {
    await form.getByRole("button", { name: /^Date/ }).click();
    await page
      .getByRole("combobox", { name: "Choose the Year" })
      .selectOption("2027");
    await page
      .getByRole("combobox", { name: "Choose the Month" })
      .selectOption("11");
    await page.locator('[data-day="2027-12-24"] button').click();
  };

  // With no date it isn't sent.
  await add.click();
  await expect(form.getByRole("button", { name: /^Date/ })).toBeFocused();
  await expect(form.locator("p").getByText("Choose a date")).toBeVisible();

  await pickChristmasEve();
  await form
    .getByRole("textbox", { name: "Name (optional)" })
    .fill("Office shut");
  await add.click();
  await expect(page.getByText("Added Closure on 24 Dec 2027")).toBeVisible();
  await expect(days.getByText("Office shut")).toBeVisible();

  // A second on the same date is refused beside it.
  await pickChristmasEve();
  await add.click();
  await expect(form.getByText("It’s already a Closure")).toBeVisible();

  // A Holiday worked stays in the list, and is restored from there.
  const scottish = days
    .getByRole("listitem")
    .filter({ hasText: "Saint Andrew's Day" });
  await expect(scottish).toContainText("Scotland");
  await scottish.getByRole("button", { name: /^Remove/ }).click();
  await expect(scottish).toContainText("Worked");
  await scottish.getByRole("button", { name: /^Restore/ }).click();
  await expect(scottish).not.toContainText("Worked");
});
