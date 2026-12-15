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

// Japan's seeded Policy sets no Timesheet, so its own is the Default's Off.
// Nothing else in the suite reads Japan's Timesheet.
test("makes Japan's Timesheet Required from today, then moves the date into the future", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/JP`);

  const grid = page.getByRole("table", { name: "Japan Policy" });
  await grid
    .getByRole("button", { name: "Timesheet: Off, from Default" })
    .click();
  let setting = page.getByRole("dialog");
  await setting.getByRole("radio", { name: /^Required/ }).check();
  // The suite's today.
  await expect(setting.getByLabel("Applies from")).toHaveValue("2026-06-15");
  await setting.getByRole("button", { name: "Save" }).click();

  const required = grid.getByRole("button", {
    name: "Timesheet: Required from 15 Jun 2026",
  });
  await expect(required).toBeVisible();
  await required.click();
  setting = page.getByRole("dialog");
  await setting.getByLabel("Applies from").fill("2026-07-06");
  await setting.getByRole("button", { name: "Save" }).click();

  await expect(
    grid.getByRole("button", { name: "Timesheet: Required from 6 Jul 2026" }),
  ).toBeVisible();
  await open(page, `${timeUrl}/policies/JP?view=changes`);
  await expect(
    page.getByRole("list", { name: "Changes" }).getByRole("listitem").first(),
  ).toContainText("Required from 15 Jun 2026 → Required from 6 Jul 2026");
});
