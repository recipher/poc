import type { Page } from "@playwright/test";

import { entitiesUrl } from "../config.ts";
import { expect, open, rowsIn, showArchived, test } from "../test.ts";

/** Next year, whose Country-years the seeded Copy holds, but for PT's. */
const nextYear = new Date().getUTCFullYear() + 1;

/** The months of next year a Monthly Pay group's periods are labelled by. */
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
].map((month) => `${month} ${nextYear}`);

/**
 * Adds an Internal Legal Entity `legalName` in `country`, run by
 * Northgate Payroll Services, whose first Pay group, Monthly, is paid on
 * the last day of the period, following the default Milestone set (the
 * Pay date, kept by the Legal Entity): the Pay group each journey runs
 * on, so none depends on the seeded Schedules. Its Legal Entity's id.
 */
async function addMonthlyPayGroup(
  page: Page,
  legalName: string,
  country: string,
) {
  await open(page, `${entitiesUrl}/entities/new?belongs-to=internal`);
  const form = page.getByRole("region", { name: "Selected Legal Entity" });
  await form.getByLabel("Legal name").fill(legalName);
  await form.getByRole("combobox", { name: "Country" }).click();
  await page.getByRole("option", { name: country }).click();
  await form
    .getByRole("combobox", { name: "Payroll provider" })
    .first()
    .click();
  await page
    .getByRole("option", { name: /Northgate Payroll Services/ })
    .click();
  await form.getByRole("combobox", { name: "Operations team" }).click();
  await page.getByRole("option", { name: "UK Payroll Team" }).click();
  const firstPayGroup = form.getByRole("group", { name: "First Pay group" });
  await firstPayGroup.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await firstPayGroup.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`Added ${legalName}`)).toBeVisible();
  await expect(page).toHaveURL(/\/entities\/[0-9A-Z]{26}\?/);
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/** Opens the Legal Entity `legalName`'s Monthly in the Schedules section. */
async function openSchedules(page: Page, legalName: string) {
  await open(
    page,
    `${entitiesUrl}/schedules?q=${encodeURIComponent(legalName)}`,
  );
  await rowsIn(page, "Schedules")
    .filter({ hasText: /^Monthly/ })
    .click();
  await expect(
    page.getByRole("heading", { level: 2, name: `${legalName} Monthly` }),
  ).toBeVisible();
}

/**
 * Generates, from the App header on the Pay group's page, next year's
 * periods, or all.
 */
async function generate(page: Page, { wholeYear }: { wholeYear?: number }) {
  await page.getByRole("link", { name: "Generate Schedules" }).click();
  await expect(
    page.getByRole("heading", { name: "Generate Schedules" }),
  ).toBeVisible();
  if (wholeYear) {
    await page
      .getByRole("group", { name: "Whole year" })
      .getByRole("button", { name: String(wholeYear) })
      .click();
  }
}

/** The Schedules grid's row for the period `label`. */
const rowOf = (page: Page, label: string) =>
  page
    .getByRole("table", { name: "Schedules" })
    .getByRole("row")
    .filter({ has: page.locator("[data-pay-period]", { hasText: label }) });

test("an Administrator generates a year, sees the Generation's result, and approves some of its Drafts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await addMonthlyPayGroup(page, "Schedules Journey One Ltd", "United Kingdom");
  await openSchedules(page, "Schedules Journey One Ltd");

  await generate(page, { wholeYear: nextYear });
  await expect(
    page.getByText(
      "12 Pay periods, built against Monthly (internal), version 2.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Generate" }).click();

  // The result: every month New, each still a Draft.
  const result = page.getByRole("region", { name: "Result" });
  await expect(page).toHaveURL(/\/generations\/[0-9A-Z]{26}\?/);
  await expect(result.getByRole("listitem")).toHaveText(
    months.map((month) => `${month} · New · Draft`),
  );

  // In the grid, every Draft is chosen: approving only the first three.
  await result.getByRole("link", { name: "View", exact: true }).click();
  for (const month of months.slice(3)) {
    await page.getByRole("checkbox", { name: `Choose ${month}` }).uncheck();
  }
  await page
    .getByRole("button", { name: "Approve 3: 3 new, 0 replace Live" })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Approve 3: 3 new, 0 replace Live",
  });
  await expect(dialog).toContainText("Each becomes Live, version 1.");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(
    page.getByText("Approved 3 Schedules for Monthly"),
  ).toBeVisible();

  for (const month of months.slice(0, 3)) {
    await expect(rowOf(page, month)).toHaveAttribute("data-status", "live");
  }
  for (const month of months.slice(3)) {
    await expect(rowOf(page, month)).toHaveAttribute("data-status", "draft");
  }
  // Each row's status stripe keeps its width, however many Milestone
  // columns the grid has.
  const stripe = await rowOf(page, months[0])
    .getByRole("cell")
    .first()
    .boundingBox();
  expect(stripe!.width).toBeGreaterThanOrEqual(4);

  // The result now says which were approved.
  await page.getByRole("link", { name: "Generations", exact: true }).click();
  await page
    .getByRole("list", { name: "Generations" })
    .getByRole("link")
    .first()
    .click();
  await expect(
    page.getByRole("region", { name: "Result" }).getByRole("listitem").first(),
  ).toHaveText(`${months[0]} · New · Approved as version 1`);
});

test("an Administrator changes a Pay group's Pay date rule, generates again, approves what replaces version 1, and still reads the Superseded version", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const legalEntityId = await addMonthlyPayGroup(
    page,
    "Schedules Journey Two Ltd",
    "United Kingdom",
  );
  await openSchedules(page, "Schedules Journey Two Ltd");
  await generate(page, { wholeYear: nextYear });
  await page.getByRole("button", { name: "Generate" }).click();
  const result = page.getByRole("region", { name: "Result" });
  await result.getByRole("button", { name: "Approve its 12 Drafts…" }).click();
  await page
    .getByRole("dialog", { name: "Approve 12: 12 new, 0 replace Live" })
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(
    page.getByText("Approved 12 Schedules for Monthly"),
  ).toBeVisible();
  const schedulesUrl = page.url();

  // Paid 3 days after the period ends now, from the Legal Entity's page.
  await open(page, `${entitiesUrl}/entities/${legalEntityId}`);
  await page.getByRole("button", { name: "Actions for Monthly" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const form = page.getByRole("region", { name: "Selected Legal Entity" });
  await form.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "Days after the period ends" })
    .click();
  await form.getByLabel("Days", { exact: true }).fill("3");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved Monthly")).toBeVisible();

  // Generated again, each month replaces its version 1.
  await open(page, schedulesUrl);
  await generate(page, { wholeYear: nextYear });
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(
    page.getByRole("region", { name: "Result" }).getByRole("listitem").first(),
  ).toHaveText(`${months[0]} · Replaces version 1 · Draft`);
  await page.getByRole("link", { name: "View", exact: true }).click();

  // The first month's Draft names what changed, and its changed Pay date
  // shows the Live one struck through beside the Draft's.
  const first = rowOf(page, months[0]!);
  await expect(first.locator("[data-pay-period]")).toContainText(
    "Replaces version 1",
  );
  await expect(first.locator("[data-pay-period]")).toContainText(
    "Pay date rule",
  );
  const payDate = first.locator("[data-pay-date]");
  const live = await payDate.locator("s").innerText();
  const draft = await payDate.locator("strong").innerText();
  expect(live).not.toEqual(draft);

  // Approving the first month alone, it becomes version 2.
  for (const month of months.slice(1)) {
    await page.getByRole("checkbox", { name: `Choose ${month}` }).uncheck();
  }
  await page
    .getByRole("button", { name: "Approve 1: 0 new, 1 replace Live" })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Approve 1: 0 new, 1 replace Live",
  });
  await expect(dialog).toContainText(`${months[0]} replaces version 1`);
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved 1 Schedule for Monthly")).toBeVisible();

  // Its versions open beneath it: 2 Live, with the Draft's date, and 1
  // Superseded, still readable, with the Live one's.
  await expect(first).toHaveAttribute("data-status", "live");
  await first.getByRole("button", { name: months[0] }).click();
  const table = page.getByRole("table", { name: "Schedules" });
  const version2 = table.locator("[data-version='2']");
  const version1 = table.locator("[data-version='1']");
  await expect(version2).toContainText("Version 2 Live");
  await expect(version2).toContainText(draft);
  await expect(version1).toContainText("Version 1 Superseded");
  await expect(version1).toContainText(live);
});

test("an Administrator is warned of a missing Country-year before generating, and the result lists the periods it skipped", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // The seeded Copy never holds PT for next year.
  await addMonthlyPayGroup(page, "Schedules Journey Três, Lda.", "Portugal");
  await openSchedules(page, "Schedules Journey Três, Lda.");

  // Next year's periods: all 12 will be skipped. (This year's last may be
  // too, as its Milestones after the Pay date reach into next year.)
  await generate(page, { wholeYear: nextYear });
  const note = page.getByRole("note", { name: "Before generating" });
  await expect(note).toContainText("12 of these Pay periods will be skipped:");
  await expect(note).toContainText(
    `Entities doesn’t hold the Holidays for PT ${nextYear}`,
  );
  await page.getByRole("button", { name: "Generate" }).click();

  const skipped = page
    .getByRole("region", { name: "Result" })
    .locator("section", {
      has: page.getByRole("heading", { name: "Skipped" }),
    })
    .getByRole("listitem");
  await expect(skipped).toHaveText(
    months.map((month) => `${month} · PT ${nextYear}`),
  );
});

test("an Administrator Archives a Pay group with Drafts, told they're discarded, and its Schedules become read-only", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const legalEntityId = await addMonthlyPayGroup(
    page,
    "Schedules Journey Four Ltd",
    "United Kingdom",
  );
  // A second Pay group, so the Monthly isn't the last open one.
  await page.getByRole("link", { name: "Add Pay group" }).click();
  const form = page.getByRole("region", { name: "Selected Legal Entity" });
  await form.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await form.getByLabel("Name").fill("Second");
  await form.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Added Second")).toBeVisible();

  await openSchedules(page, "Schedules Journey Four Ltd");
  const schedulesUrl = page.url();
  await generate(page, { wholeYear: nextYear });
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("region", { name: "Result" })).toBeVisible();

  // Its Archive dialog says it discards the 12 Drafts.
  await open(page, `${entitiesUrl}/entities/${legalEntityId}`);
  await page.getByRole("button", { name: "Actions for Monthly" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  const dialog = page.getByRole("dialog", { name: "Archive Monthly?" });
  await expect(dialog).toContainText(
    "It discards its 12 Draft Schedules, which restoring won’t bring back.",
  );
  await dialog.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Archived Monthly")).toBeVisible();

  // Its Schedules say why they're read-only, with no Generate, and no
  // Draft left to choose.
  await open(page, schedulesUrl);
  await expect(
    page.getByText(
      "Archived: its Live Schedules stay readable. Restore it to generate.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Generate", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(
    page
      .getByRole("table", { name: "Schedules" })
      .locator("[data-status='draft']"),
  ).toHaveCount(0);

  // The list has it only under Show Archived.
  await showArchived(page);
  await expect(
    rowsIn(page, "Schedules").filter({ hasText: /^Monthly.*Archived$/ }),
  ).toHaveAttribute("aria-current", "page");
});

test("an Administrator Archives a Supplementary cycle with Drafts, finds it read-only under Show Archived, and Restores it with none", async ({
  page,
}) => {
  // The longest journey: it adds, generates, Archives and Restores.
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const legalEntityId = await addMonthlyPayGroup(
    page,
    "Schedules Journey Five Ltd",
    "United Kingdom",
  );
  const cyclesTab = `${entitiesUrl}/entities/${legalEntityId}/supplementary-cycles`;

  // Adds "Monthly commission", paid on the last day of the period.
  await open(page, cyclesTab);
  await page.getByRole("link", { name: "Add Supplementary cycle" }).click();
  await expect(
    page.getByRole("heading", { name: "Add a Supplementary cycle to Monthly" }),
  ).toBeVisible();
  const form = page.getByRole("region", { name: "Selected Legal Entity" });
  await form.getByLabel("Name").fill("Monthly commission");
  await form.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Monthly", exact: true }).click();
  await form.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
  await form.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Added Monthly commission")).toBeVisible();

  // Generates its next year: twelve Drafts.
  await openSchedules(page, "Schedules Journey Five Ltd");
  await page.getByRole("link", { name: "Generate Schedules" }).click();
  await page.getByRole("combobox", { name: "Cycle" }).click();
  await page.getByRole("option", { name: "Monthly commission" }).click();
  await expect(page).toHaveURL(/[?&]cycle=[0-9A-Z]{26}/);
  await page
    .getByRole("group", { name: "Whole year" })
    .getByRole("button", { name: String(nextYear) })
    .click();
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(
    page.getByRole("region", { name: "Result" }).getByRole("listitem"),
  ).toHaveCount(12);

  // Archives it, told its Drafts are discarded.
  await open(page, cyclesTab);
  await page
    .getByRole("button", { name: "Actions for Monthly commission" })
    .click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Archive Monthly commission?",
  });
  await expect(dialog).toContainText(
    "It discards its 12 Draft Schedules, which restoring won’t bring back.",
  );
  await dialog.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Archived Monthly commission")).toBeVisible();
  const cycle = page.locator("[data-cycle]", { hasText: "Monthly commission" });
  await expect(cycle).toHaveCount(0);

  // Under Show Archived, it's marked Archived.
  await page.getByRole("switch", { name: "Show Archived" }).click();
  await expect(cycle).toContainText("Archived");

  // The timeline leaves it out, and Show Archived shows it, with no Draft
  // and nothing to choose.
  await openSchedules(page, "Schedules Journey Five Ltd");
  const strip = page.getByRole("list", { name: "Cycles" });
  await expect(strip.getByRole("listitem")).toHaveText(["Regular"]);
  await page.getByRole("switch", { name: "Show Archived" }).click();
  await expect(strip.getByRole("listitem")).toHaveText([
    "Regular",
    /Monthly commission\s*Archived/,
  ]);
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  // Restored, it's open again, with none of its Drafts back.
  await open(page, cyclesTab);
  await page.getByRole("switch", { name: "Show Archived" }).click();
  await page
    .getByRole("button", { name: "Actions for Monthly commission" })
    .click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(page.getByText("Restored Monthly commission")).toBeVisible();
  await expect(cycle).not.toContainText("Archived");
  await openSchedules(page, "Schedules Journey Five Ltd");
  await expect(
    page
      .getByRole("table", { name: "Schedules" })
      .locator("[data-status='draft']"),
  ).toHaveCount(0);
});

test("an Administrator adds a Quarterly Supplementary cycle, generates it, sees it clash with the Regular cycle, and approves both Cycles' Drafts together", async ({
  page,
}) => {
  // Two Cycles to set up and generate: three times the usual journey.
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  const legalEntityId = await addMonthlyPayGroup(
    page,
    "Schedules Journey Six Ltd",
    "United Kingdom",
  );

  // A Quarterly bonus from 1 January next year, paid on the last day of
  // the period, as the Monthly is: each quarter's Pay date is a month's.
  await open(
    page,
    `${entitiesUrl}/entities/${legalEntityId}/supplementary-cycles`,
  );
  await page.getByRole("link", { name: "Add Supplementary cycle" }).click();
  await expect(
    page.getByRole("heading", { name: "Add a Supplementary cycle to Monthly" }),
  ).toBeVisible();
  await page.getByLabel("Name").fill("Quarterly bonus");
  await page.getByRole("combobox", { name: "Pay frequency" }).click();
  await page.getByRole("option", { name: "Quarterly" }).click();
  await page.getByLabel("Period start").click();
  const calendar = page.locator("[data-slot=calendar]");
  await calendar
    .getByRole("combobox", { name: "Choose the Year" })
    .selectOption(String(nextYear));
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption("0");
  await calendar.locator(`[data-day="${nextYear}-01-01"] button`).click();
  await page.getByRole("combobox", { name: "Pay date rule" }).click();
  await page
    .getByRole("option", { name: "On the last day of the period" })
    .click();
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Added Quarterly bonus")).toBeVisible();

  // Next year of each Cycle: 12 Regular Drafts, 4 Quarterly ones.
  await openSchedules(page, "Schedules Journey Six Ltd");
  const schedulesUrl = page.url();
  await generate(page, { wholeYear: nextYear });
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("region", { name: "Result" })).toBeVisible();
  await open(page, schedulesUrl);
  await page.getByRole("link", { name: "Generate Schedules" }).click();
  await page.getByRole("combobox", { name: "Cycle" }).click();
  await page.getByRole("option", { name: "Quarterly bonus" }).click();
  // Its own form, on its own periods, once it opens.
  await expect(page).toHaveURL(/[?&]cycle=[0-9A-Z]{26}/);
  await expect(page.getByRole("combobox", { name: "Cycle" })).toHaveText(
    "Quarterly bonus",
  );
  await page
    .getByRole("group", { name: "Whole year" })
    .getByRole("button", { name: String(nextYear) })
    .click();
  await expect(page.getByLabel("From")).toHaveText(`Jan – Mar ${nextYear}`);
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("region", { name: "Result" })).toBeVisible();
  await open(page, schedulesUrl);

  // Each quarter's Pay date falls on its last month's, and so do the
  // Milestones the seeded default sets count back from it: clashes, each
  // flagged, none refused.
  const clashes = page.getByRole("region", {
    name: /^\d+ days have dates from more than one Cycle$/,
  });
  await expect(
    clashes
      .getByRole("listitem")
      .filter({ hasText: `Quarterly bonus Jan – Mar ${nextYear} Pay date` }),
  ).toContainText(`Regular Mar ${nextYear} Pay date`);
  const exactRow = (label: string) =>
    page
      .getByRole("table", { name: "Schedules" })
      .getByRole("row")
      .filter({
        has: page.locator("[data-pay-period] [data-label]", {
          hasText: new RegExp(`^${label}$`),
        }),
      });
  await expect(
    exactRow(`Jan – Mar ${nextYear}`).locator('[data-milestone="Pay date"]'),
  ).toHaveAttribute("data-clash", "true");
  await expect(
    exactRow(`Jan ${nextYear}`).locator('[data-milestone="Pay date"]'),
  ).not.toHaveAttribute("data-clash");

  await page
    .getByRole("button", { name: "Approve 16: 16 new, 0 replace Live" })
    .click();
  await page
    .getByRole("dialog", { name: "Approve 16: 16 new, 0 replace Live" })
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(
    page.getByText("Approved 16 Schedules for Monthly"),
  ).toBeVisible();
  await expect(exactRow(`Mar ${nextYear}`)).toHaveAttribute(
    "data-status",
    "live",
  );
  await expect(exactRow(`Jan – Mar ${nextYear}`)).toHaveAttribute(
    "data-status",
    "live",
  );
  await expect(clashes).toBeVisible();
});

/**
 * The first Wednesday of next year's `month` (1–12) on or after its
 * `from`th, a working day in the United Kingdom, so its Pay date doesn't
 * move: its ISO date and as the timeline labels it, "12 Mar".
 */
function wednesdayOf(month: number, from: number) {
  const day = new Date(Date.UTC(nextYear, month - 1, from));
  while (day.getUTCDay() !== 3) day.setUTCDate(day.getUTCDate() + 1);
  return {
    iso: day.toISOString().slice(0, 10),
    label: `${day.getUTCDate()} ${months[month - 1]!.slice(0, 3)}`,
  };
}

/** Picks `iso` in the dialog `dialog`'s Pay date calendar. */
async function pickPayDate(
  page: Page,
  dialog: ReturnType<Page["getByRole"]>,
  iso: string,
) {
  await dialog.getByLabel("Pay date").click();
  const calendar = page.locator("[data-slot=calendar]");
  await calendar
    .getByRole("combobox", { name: "Choose the Year" })
    .selectOption(iso.slice(0, 4));
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption(String(Number(iso.slice(5, 7)) - 1));
  await calendar.locator(`[data-day="${iso}"] button`).click();
}

/**
 * Adds, from the Schedules tab, the Off-cycle `name`, picked for `payDate`
 * and following the default Milestone set, generating its Draft, then
 * approves it from the Generation's result.
 */
async function addAndApproveOffCycle(
  page: Page,
  name: string,
  payDate: string,
) {
  await page.getByRole("button", { name: "Add Off-cycle" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Add an Off-cycle to Monthly",
  });
  await expect(dialog.getByRole("button", { name: "Add" })).toBeEnabled();
  await dialog.getByLabel("Name").fill(name);
  await pickPayDate(page, dialog, payDate);
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(page.getByText(`Added ${name}`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    `${name} · New · Draft`,
  );
  await page.getByRole("link", { name: "View", exact: true }).click();
  await page
    .getByRole("button", { name: "Approve 1: 1 new, 0 replace Live" })
    .click();
  await page
    .getByRole("dialog", { name: "Approve 1: 1 new, 0 replace Live" })
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(page.getByText("Approved 1 Schedule for Monthly")).toBeVisible();
  await expect(rowOf(page, name)).toHaveAttribute("data-status", "live");
}

test("an Administrator adds and approves an Off-cycle, changes its Pay date, generates it again and approves version 2 over version 1", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await addMonthlyPayGroup(
    page,
    "Schedules Journey Seven Ltd",
    "United Kingdom",
  );
  await openSchedules(page, "Schedules Journey Seven Ltd");
  const march = wednesdayOf(3, 8);
  const [first, second] = [wednesdayOf(4, 1), wednesdayOf(4, 15)];
  await addAndApproveOffCycle(page, "Retention payment", march.iso);
  const offCycle = rowOf(page, "Retention payment");

  /** Re-dates it to `payDate` from its panel's Edit. */
  async function redate(payDate: string) {
    await page
      .getByRole("button", { name: "Retention payment settings" })
      .click();
    await page
      .getByRole("dialog", { name: "Retention payment" })
      .getByRole("button", { name: "Edit" })
      .click();
    const edit = page.getByRole("dialog", { name: "Edit Retention payment" });
    await expect(edit.getByRole("button", { name: "Save" })).toBeEnabled();
    await pickPayDate(page, edit, payDate);
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved Retention payment")).toBeVisible();
    await expect(edit).toBeHidden();
  }

  // Re-dated, it generates nothing: still Live on version 1's Pay date.
  await redate(first.iso);
  await expect(offCycle).toHaveAttribute("data-status", "live");
  // Generated again from its panel, it has a Draft replacing version 1.
  await page
    .getByRole("button", { name: "Retention payment settings" })
    .click();
  await page
    .getByRole("dialog", { name: "Retention payment" })
    .getByRole("button", { name: "Generate again" })
    .click();
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    "Retention payment · Replaces version 1 · Draft",
  );
  await page.getByRole("link", { name: "View", exact: true }).click();
  await expect(offCycle).toHaveAttribute("data-status", "draft");

  // Re-dated again, that Draft is Out of date: approving it is refused,
  // offering to generate it again.
  await redate(second.iso);
  await expect(offCycle).toHaveAttribute("data-out-of-date", "true");
  await page
    .getByRole("button", { name: "Approve 1: 0 new, 1 replace Live" })
    .click();
  await page
    .getByRole("dialog", { name: "Approve 1: 0 new, 1 replace Live" })
    .getByRole("button", { name: "Approve" })
    .click();
  const refusal = page.getByRole("alert").filter({ hasText: "Out of date" });
  await expect(refusal).toContainText(
    "Off-cycle Retention payment is Out of date: generate it again to approve it.",
  );
  await refusal.getByRole("button", { name: "Generate again" }).click();
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    "Retention payment · Replaces version 1 · Draft",
  );
  await page.getByRole("link", { name: "View", exact: true }).click();
  await expect(offCycle).toHaveAttribute("data-status", "draft");
  await expect(offCycle).not.toHaveAttribute("data-out-of-date", "true");
  await page
    .getByRole("button", { name: "Approve 1: 0 new, 1 replace Live" })
    .click();
  await page
    .getByRole("dialog", { name: "Approve 1: 0 new, 1 replace Live" })
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(page.getByText("Approved 1 Schedule for Monthly")).toBeVisible();

  // Version 2 Live, on its new Pay date; version 1 Superseded.
  await expect(offCycle).toHaveAttribute("data-status", "live");
  await offCycle.getByRole("button", { name: "Retention payment" }).click();
  const table = page.getByRole("table", { name: "Schedules" });
  await expect(table.locator("[data-version='2']")).toContainText(
    "Version 2 Live",
  );
  await expect(table.locator("[data-version='2']")).toContainText(second.label);
  await expect(table.locator("[data-version='1']")).toContainText(
    "Version 1 Superseded",
  );
  await expect(table.locator("[data-version='1']")).toContainText(march.label);
});

test("an Administrator calls off a Live Off-cycle by Archiving it, and finds its Schedule still Live, read-only and marked Archived under Show Archived", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await addMonthlyPayGroup(
    page,
    "Schedules Journey Eight Ltd",
    "United Kingdom",
  );
  await openSchedules(page, "Schedules Journey Eight Ltd");
  await addAndApproveOffCycle(page, "Spot bonus", wednesdayOf(3, 8).iso);

  await page.getByRole("button", { name: "Spot bonus settings" }).click();
  await page
    .getByRole("dialog", { name: "Spot bonus" })
    .getByRole("button", { name: "Archive" })
    .click();
  await page
    .getByRole("dialog", { name: "Archive Spot bonus?" })
    .getByRole("button", { name: "Archive" })
    .click();
  await expect(page.getByText("Archived Spot bonus")).toBeVisible();

  // It leaves the default view, and Show Archived shows it.
  const strip = page.getByRole("list", { name: "Cycles" });
  await expect(strip.getByRole("listitem")).toHaveText(["Regular"]);
  await expect(rowOf(page, "Spot bonus")).toHaveCount(0);
  await page.getByRole("switch", { name: "Show Archived" }).click();
  await expect(strip.getByRole("listitem")).toHaveText([
    "Regular",
    /Spot bonus\s*Archived/,
  ]);
  const offCycle = rowOf(page, "Spot bonus");
  await expect(offCycle).toHaveAttribute("data-status", "live");
  await expect(offCycle.locator("[data-cycle]")).toContainText("Archived");
  await expect(offCycle.getByRole("checkbox")).toHaveCount(0);
});
