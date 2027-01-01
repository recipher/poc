import type { Page } from "@playwright/test";

import { timeUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// sanne's My time off on the suite's fixed today (`TIME_TODAY`, Monday 15 June
// 2026), from the seeded Copies and records: she's Acme's in the
// Netherlands, on the Default Policy's Leave year, with 38 days of Annual
// leave (Acme's 27, +11 carried over from 2025: 4 statutory, to use by 30
// June, and 7 extra, to use by 31 December 2030), 2 taken in May and 5.5
// booked (29 June's morning, 20 to 24 July): her statutory days are 2.5
// used, 1.5 unused, This year's 22 of its 27 left, and her extra days, used
// after This year's, all 7 left. Her journey keeps clear of them.

test.use({ user: "sanne" });

const day = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}:`) });

/** The Balance of `type` on the strip above the calendar. */
const balance = (page: Page, type: string) =>
  page
    .getByRole("region", { name: "Balances" })
    .getByRole("listitem")
    .filter({ hasText: type });

test("shows the Leave year today falls in, with today and Holidays marked", async ({
  page,
}) => {
  await page.goto(`${timeUrl}/my-time-off`);

  await expect(
    page.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
  ).toBeVisible();
  await expect(
    page.getByLabel(
      "Monday 15 June 2026: Working day, 7 hours 30 minutes, today",
    ),
  ).toHaveAttribute("aria-current", "date");
  await expect(
    page.getByLabel("Friday 25 December 2026: Christmas Day (Holiday)"),
  ).toBeVisible();

  await page.getByRole("link", { name: "Next Leave year" }).click();
  await expect(page).toHaveURL(`${timeUrl}/my-time-off/2027`);
  await expect(
    page.getByText("Leave year 1 Jan 2027 – 31 Dec 2027"),
  ).toBeVisible();
});

test("requests Annual leave, Requested with her Balance reduced, then reports Sickness with no end date", async ({
  page,
}) => {
  await open(page, `${timeUrl}/my-time-off`);
  const annual = balance(page, "Annual leave");
  await expect(annual.getByText("30.5 days left")).toBeVisible();
  // Carried days first, in their own row, to use by 30 June.
  await expect(annual).toContainText(
    "Carried from 2025 use by 30 Jun1.5 of 4 left",
  );
  await expect(annual).toContainText("This year’s22 of 27 left");
  // The extra days last, outlasting the year.
  await expect(annual).toContainText(
    "Carried from 2025 use by 31 December 20307 of 7 left",
  );

  // Monday 7 to Friday 11 September, five Working days to come.
  await day(page, "Monday 7 September 2026").click();
  await day(page, "Friday 11 September 2026").click();
  const asking = page.getByRole("form", { name: "Time off" });
  await expect(asking.getByRole("combobox", { name: "Type" })).not.toBeEmpty();
  await asking.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Annual leave" }).click();
  const counts = asking.getByRole("region", { name: "What it counts" });
  await expect(counts).toContainText("Counts 5 days");
  await expect(counts).toContainText(
    "Goes to an Approver to approve or decline.",
  );
  // Her Account has no steps of its own, so it's the default's one.
  const approvers =
    "a Workforce manager, an HR manager, the Account Owner or the HR team";
  await expect(
    asking.getByRole("list", { name: "Who approves it" }),
  ).toContainText(approvers.slice(2));
  await asking.getByRole("button", { name: "Request Leave" }).click();
  await expect(
    page
      .getByRole("region", { name: "Requested" })
      .getByRole("link", { name: /7 Sep 2026/ }),
  ).toContainText(`Waiting for ${approvers}`);

  await expect(
    page.getByRole("button", {
      name: "Monday 7 September 2026: Working day, 7 hours 30 minutes, Annual leave (Requested)",
    }),
  ).toBeVisible();
  await expect(annual.getByText("25.5 days left")).toBeVisible();
  // After 30 June, so from This year's alone: the carried days untouched.
  await expect(annual).toContainText(
    "Carried from 2025 use by 30 Jun1.5 of 4 left",
  );
  await expect(annual).toContainText("This year’s17 of 27 left");
  await expect(annual.getByText(/5 awaiting a decision/)).toBeVisible();

  // Off sick from today, not knowing when she'll be back.
  await day(page, "Monday 15 June 2026").click();
  await day(page, "Monday 15 June 2026").click();
  const reporting = page.getByRole("form", { name: "Time off" });
  await reporting.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "Sickness" }).click();
  await reporting.getByLabel("I don’t know when I’ll be back").check();
  await expect(
    reporting.getByRole("region", { name: "What it counts" }),
  ).toContainText("growing each Working day until you end it");
  await reporting.getByRole("button", { name: "Report Absence" }).click();

  // Drawn to today, and open, with no last day.
  const sick = page.getByRole("button", {
    name: "Monday 15 June 2026: Working day, 7 hours 30 minutes, Sickness (Recorded), today",
  });
  await sick.click();
  const shown = page.getByRole("region", { name: "Opened Time off" });
  await expect(shown.getByRole("heading", { name: "Sickness" })).toBeVisible();
  await expect(shown.getByText("Recorded", { exact: true })).toBeVisible();
  await expect(
    shown.getByText(/From 15 Jun 2026, with no last day yet/),
  ).toBeVisible();
});
