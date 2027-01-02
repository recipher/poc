import { timeUrl } from "../config.ts";
import { expect, open, pickDate, test } from "../test.ts";

// alice, the Administrator, in Policies on the seeded Types and Policies:
// the United Kingdom's Policy gives Annual leave 28 days over the Default's
// 25, up to 5 carrying over for 3 months, and Hannah Price, Unallocated in
// the United Kingdom, has it whole, +3 carried over from 2025, all used in
// February. Nothing else in the suite reads the United Kingdom's Annual
// leave.

const hannah = "Hannah Price";

test("sets monthly Accrual, sees it on My time off, then adjusts a Worker's Entitlement under the United Kingdom's Policy", async ({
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
  await setting.getByRole("combobox", { name: "Accrual" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(
    grid.getByRole("button", {
      name: "Annual leave: 30 days a year, approval in advance, no backdating, up to 5 days carry over, for 3 months",
    }),
  ).toBeVisible();

  await open(page, `${timeUrl}/my-time-off`);
  const annual = page
    .getByRole("region", { name: "Balances" })
    .getByRole("button", { name: /Annual leave/ });
  await expect(annual).toContainText("Earned so far 12.5 of 30");
  await expect(annual.locator('[data-part="earned"]')).toBeVisible();

  await open(page, `${timeUrl}/policies/GB?view=changes`);
  await expect(
    page.getByRole("list", { name: "Changes" }).getByRole("listitem").first(),
  ).toContainText("earned monthly");

  await open(page, `${timeUrl}/entitlements?q=Hannah`);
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
  await expect(setting.getByLabel("Applies from")).toContainText("15 Jun 2026");
  await setting.getByRole("button", { name: "Save" }).click();

  const required = grid.getByRole("button", {
    name: "Timesheet: Required from 15 Jun 2026",
  });
  await expect(required).toBeVisible();
  await required.click();
  setting = page.getByRole("dialog");
  await pickDate(page, setting, "Applies from", "2026-07-06");
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved the Timesheet")).toBeVisible();

  await expect(
    grid.getByRole("button", { name: "Timesheet: Required from 6 Jul 2026" }),
  ).toBeVisible();
  await open(page, `${timeUrl}/policies/JP?view=changes`);
  await expect(
    page.getByRole("list", { name: "Changes" }).getByRole("listitem").first(),
  ).toContainText("Required from 15 Jun 2026 → Required from 6 Jul 2026");
});

// Portugal has no seeded Policy, so the Default's Types reach it unchanged.
// Nothing else in the suite reads Portugal's Policy.
test("adds a Policy for Portugal, sets a Type per Arrival and Annual leave's Protected days, and reads both in its grid", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/PT`);

  await expect(
    page.getByRole("heading", { name: "No Policy for Portugal yet" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const grid = page.getByRole("table", { name: "Portugal Policy" });
  await grid.getByRole("button", { name: /^Maternity leave: / }).click();
  let setting = page.getByRole("dialog");
  await setting.getByRole("radio", { name: /^Doesn’t count/ }).check();
  await expect(setting.getByRole("combobox", { name: "Accrual" })).toHaveCount(
    0,
  );
  await setting.getByRole("radio", { name: /^Per Arrival/ }).check();
  await expect(setting.getByRole("combobox", { name: "Accrual" })).toHaveCount(
    0,
  );
  await setting.getByRole("spinbutton", { name: "Allowance" }).fill("17");
  await setting.getByRole("spinbutton", { name: "Window opens" }).fill("6");
  await expect(
    setting.getByText(
      "For a child due 10 Mar 2027, Leave may be taken from 27 Jan 2027 to 9 Mar 2028.",
      { exact: false },
    ),
  ).toBeVisible();
  await setting.getByRole("button", { name: "Save" }).click();

  await expect(
    grid.getByRole("button", {
      name: "Maternity leave: 17 weeks an Arrival, from 6 weeks before to 1 year after, any number of Blocks",
    }),
  ).toBeVisible();

  await grid
    .getByRole("button", { name: /^Annual leave’s Protected days: None/ })
    .click();
  setting = page.getByRole("dialog");
  await setting.getByRole("checkbox", { name: "Maternity leave" }).check();
  await setting.getByRole("button", { name: "Save" }).click();

  await expect(
    grid.getByRole("button", {
      name: "Annual leave’s Protected days: Maternity leave, for 12 months",
    }),
  ).toBeVisible();
  await expect(
    grid.getByRole("button", {
      name: "Maternity leave: 17 weeks an Arrival, from 6 weeks before to 1 year after, any number of Blocks",
    }),
  ).toBeVisible();
});

// Belgium has no seeded Policy, and nothing else in the suite reads its.
test("lists what a Type is given for in a new Policy for Belgium, and reads its Cases in the grid", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/BE`);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const grid = page.getByRole("table", { name: "Belgium Policy" });
  await grid.getByRole("button", { name: /^Family-event leave: / }).click();
  const setting = page.getByRole("dialog");
  await setting.getByRole("radio", { name: /^Per Occasion/ }).check();
  await setting.getByRole("radio", { name: /^A list of Cases/ }).check();
  await setting.getByRole("button", { name: "Next: list the Cases" }).click();

  const listing = page.getByRole("dialog", {
    name: "Family-event leave’s Cases in Belgium",
  });
  await expect(listing).toContainText("Nothing is saved until this is.");
  await listing.getByLabel("Case’s name").fill("Marriage");
  await listing.getByRole("spinbutton", { name: "Allowance" }).fill("2");
  await listing.getByRole("button", { name: "Add a Case" }).click();
  await listing.getByLabel("Case’s name").fill("Death of a parent or child");
  await listing.getByRole("spinbutton", { name: "Allowance" }).fill("10");
  await listing.getByRole("button", { name: "Add a Case" }).click();
  await listing.getByLabel("Case’s name").fill("A family council");
  await listing.getByRole("checkbox", { name: "No fixed amount" }).check();
  await listing.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // As the server keeps them, not as the dialog left them.
  await open(page, `${timeUrl}/policies/BE`);
  await expect(
    grid.getByRole("button", { name: /^Family-event leave: / }),
  ).toContainText("Per Occasion, by Case");
  const cases = grid.getByRole("button", {
    name: /^Family-event leave’s Cases: /,
  });
  await expect(cases).toContainText("Marriage: 2 days");
  await expect(cases).toContainText("Death of a parent or child: 10 days");
  await expect(cases).toContainText("A family council: No fixed amount");
});
