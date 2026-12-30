import { timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// alice, the Administrator. Only looks: nothing is saved.
test("scrolls a Type's settings inside their dialog, and ends the dialog at its buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await open(page, `${timeUrl}/policies/GB`);
  await page
    .getByRole("table", { name: "United Kingdom Policy" })
    .getByRole("button", { name: /^Annual leave: / })
    .click();
  const dialog = page.getByRole("dialog");
  // Its lowest button, wrapped under Save.
  const lowest = dialog.getByRole("button", { name: /^Withdraw in / });
  await expect(lowest).toBeVisible();

  // Its opening zooms it, so it's measured once that's over.
  await expect(async () => {
    const below = await lowest.evaluate((button) => {
      const dialog = button.closest<HTMLElement>('[role="dialog"]')!;
      dialog.scrollTop = dialog.scrollHeight;
      return (
        dialog.getBoundingClientRect().bottom -
        button.getBoundingClientRect().bottom
      );
    });
    // Its padding, and no more.
    expect(below).toBeGreaterThan(0);
    expect(below).toBeLessThan(40);
  }).toPass({ timeout: 5000 });
});
