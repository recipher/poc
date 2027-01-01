import { expect, test } from "@playwright/test";

/** Pressed for as long as a finger does, as focus moves while a key is down. */
const press = { delay: 100 };

test("arrow keys move a radio group’s focus and choice together", async ({
  mount,
  page,
}) => {
  await mount("radio-group/InAField");
  const group = page.getByRole("radiogroup", { name: "Pay frequency" });
  const option = (name: string) => group.getByRole("radio", { name });

  // One stop for the whole group, on the chosen option.
  await page.keyboard.press("Tab");
  await expect(option("Monthly")).toBeFocused();

  await page.keyboard.press("ArrowDown", press);
  await expect(option("Weekly")).toBeFocused();
  await expect(option("Weekly")).toBeChecked();
  await expect(option("Monthly")).not.toBeChecked();

  await page.keyboard.press("ArrowRight", press);
  await expect(option("Fortnightly")).toBeFocused();
  await expect(option("Fortnightly")).toBeChecked();

  await page.keyboard.press("ArrowUp", press);
  await expect(option("Weekly")).toBeChecked();
});

test("arrow keys pass a disabled radio option", async ({ mount, page }) => {
  await mount("radio-group/OneDisabled");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown", press);
  await expect(page.getByRole("radio", { name: "Weekly" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "Monthly" })).not.toBeChecked();
});
