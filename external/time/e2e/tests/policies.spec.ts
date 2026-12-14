import { timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// alice, the Administrator, in Policies on the seeded Types and Policies:
// the United Kingdom's Policy gives Annual leave 28 days over the Default's
// 25, up to 5 carrying over for 3 months, and Hannah Price, Unallocated in
// the United Kingdom, has it whole, +3 carried over from 2025, all used in
// February. Nothing else in the suite reads the United Kingdom's Annual
// leave.

const hannah = "Hannah Price";

test("changes one cell of the United Kingdom's Policy, then adjusts a Worker's Entitlement under it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/GB`);

  const grid = page.getByRole("table", { name: "United Kingdom Policy" });
  await grid
    .getByRole("button", {
      name: "Annual leave: 28 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months",
    })
    .click();
  const setting = page.getByRole("dialog");
  await setting.getByRole("spinbutton", { name: "Allowance" }).fill("30");
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(
    grid.getByRole("button", {
      name: "Annual leave: 30 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months",
    }),
  ).toBeVisible();

  await open(page, `${timeUrl}/policies/entitlements?q=Hannah`);
  const cell = page.getByRole("button", {
    name: `Adjust ${hannah}’s Annual leave`,
  });
  await expect(cell).toHaveText(/^33/);
  await cell.click();
  const adjusting = page.getByRole("dialog");
  await adjusting.getByRole("spinbutton", { name: "Days" }).fill("2");
  await adjusting
    .getByRole("textbox", { name: "Reason" })
    .fill("Carried over from last year");
  await adjusting.getByRole("button", { name: "Adjust" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(cell).toContainText("35");
  await expect(cell).toContainText("+2");
  await expect(
    page
      .getByRole("region", { name: /Adjustments/ })
      .getByText(/Carried over from last year/),
  ).toBeVisible();
});
