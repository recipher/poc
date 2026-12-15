import type { Page } from "@playwright/test";

import { timeUrl, today } from "../config.ts";
import { expect, open, test, enterTime } from "../test.ts";

// Two Workers' own Timesheets on the suite's fixed today (`TIME_TODAY`,
// Monday 15 June 2026), each a Worker in Spain no other spec touches, added
// by the suite's database setup: Spain's Policy, as the seed sets it,
// requires a record from Monday 18 May, and neither has one, so every
// Working day from then to Friday 12 June, 20 of them, is Missing. Which
// days the Week sheet opens comes from the browser's clock (ADR 0077), so
// it's fixed on the same today.

/** The Week sheet's row for the day `name` ("Mon 1 Jun"). */
const row = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Week sheet" })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) });

/** The Missing days above the Week sheet. */
const missing = (page: Page) => page.getByRole("region", { name: "Missing" });

/** Opens My timesheet with the browser's clock on the suite's today. */
async function openMyTimesheet(page: Page, query = "") {
  await page.clock.setFixedTime(new Date(`${today}T10:00:00`));
  await open(page, `${timeUrl}/my-timesheet${query}`);
}

test.describe("recording a week", () => {
  test.use({ user: "lucia" });

  test("fills in Missing days with two Stretches, Same as and Copy last week, and they clear", async ({
    page,
  }) => {
    await openMyTimesheet(page);
    await expect(missing(page)).toContainText("20 days need a record.");

    // The Monday a fortnight back, from the Missing list.
    await missing(page).getByRole("link", { name: "Mon 1 Jun" }).click();
    await expect(page).toHaveURL(`${timeUrl}/my-timesheet?week=2026-06-01`);

    // Two Stretches, a 45-minute Break between them.
    await row(page, "Mon 1 Jun").click();
    const opened = row(page, "Mon 1 Jun");
    await enterTime(opened.getByLabel("Start"), "09:00");
    await enterTime(opened.getByLabel("End"), "13:00");
    await opened.getByRole("button", { name: "+ Stretch" }).click();
    await enterTime(opened.getByLabel("Start").nth(1), "13:45");
    await enterTime(opened.getByLabel("End").nth(1), "17:30");
    await expect(opened.getByText("45m break")).toBeVisible();
    await opened.getByRole("button", { name: "Save" }).click();

    const monday = row(page, "Mon 1 Jun");
    await expect(monday).toContainText("09:00–13:00");
    await expect(monday).toContainText("45m break");
    await expect(monday).toContainText("13:45–17:30");
    await expect(monday).toContainText("7h 45m");

    // Tuesday the same, in one click.
    await row(page, "Tue 2 Jun")
      .getByRole("button", { name: "Same as Mon 1 Jun" })
      .click();
    await expect(row(page, "Tue 2 Jun")).toContainText("13:45–17:30");
    await expect(
      page.getByRole("region", { name: "Week sheet" }).getByRole("row", {
        name: "Total 15h 30m",
      }),
    ).toBeVisible();
    await expect(missing(page)).toContainText("18 days need a record.");

    // The week after, its empty Monday and Tuesday filled from this one.
    await page.getByRole("link", { name: "Next week" }).click();
    await expect(page).toHaveURL(`${timeUrl}/my-timesheet?week=2026-06-08`);
    await page
      .getByRole("button", { name: "Copy last week into empty days" })
      .click();
    await expect(page.getByRole("status")).toHaveText("Filled 2 days.");
    await expect(row(page, "Mon 8 Jun")).toContainText("09:00–13:00");
    await expect(row(page, "Tue 9 Jun")).toContainText("13:45–17:30");
    await expect(row(page, "Wed 10 Jun")).not.toContainText(":");

    // The four days recorded have left the Missing list.
    await expect(missing(page)).toContainText("16 days need a record.");
    for (const day of ["Mon 1 Jun", "Tue 2 Jun", "Mon 8 Jun", "Tue 9 Jun"]) {
      await expect(missing(page).getByRole("link", { name: day })).toHaveCount(
        0,
      );
    }
    await expect(
      missing(page).getByRole("link", { name: "Wed 3 Jun" }),
    ).toBeVisible();
  });
});

test.describe("a Correction", () => {
  test.use({ user: "diego" });

  test("changes a day from last week, asked for a reason, and the day shows Changed", async ({
    page,
  }) => {
    await openMyTimesheet(page, "?week=2026-06-08");

    // Recorded for the first time, however late: no reason asked.
    await row(page, "Wed 10 Jun").click();
    let opened = row(page, "Wed 10 Jun");
    await expect(opened).not.toContainText("Changing a recorded day");
    await enterTime(opened.getByLabel("Start"), "08:00");
    await enterTime(opened.getByLabel("End"), "16:00");
    await opened.getByRole("button", { name: "Save" }).click();
    // Saved and closed: the open row's pickers show its times too.
    await expect(opened.getByRole("button", { name: "Save" })).toHaveCount(0);
    await expect(row(page, "Wed 10 Jun")).toContainText("08:00–16:00");
    await expect(row(page, "Wed 10 Jun")).not.toContainText("Changed");

    // Changed past midday the day after: a Correction.
    await row(page, "Wed 10 Jun").click();
    opened = row(page, "Wed 10 Jun");
    await expect(opened).toContainText(
      "Changing a recorded day. It says 08:00–16:00.",
    );
    await enterTime(opened.getByLabel("End"), "17:30");
    await opened.getByRole("button", { name: "Save" }).click();
    await expect(opened.getByRole("alert")).toHaveText(
      "Say why you’re changing this day.",
    );

    await opened.getByLabel("Why").fill("Stayed late to finish the pour.");
    await opened.getByRole("button", { name: "Save" }).click();

    const wednesday = row(page, "Wed 10 Jun");
    await expect(wednesday).toContainText("08:00–17:30");
    await expect(wednesday).toContainText("9h 30m");
    const changed = wednesday.getByRole("button", { name: "Changed" });
    await expect(changed).toBeVisible();

    // What it said before, and why, on hover.
    await changed.hover();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toContainText("Was 08:00–16:00");
    await expect(tooltip).toContainText("Stayed late to finish the pour.");
  });
});
