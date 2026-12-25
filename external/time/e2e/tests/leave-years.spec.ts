import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Leave years by each Worker's Start date (ADR 0104) on the suite's fixed
// today, Monday 15 June 2026: alice, the Administrator, adds Italy's Policy,
// which the seed leaves unmade, and moves its Leave year from the Default
// Policy's 1 January to the Start date. giulia, Unallocated in Italy since
// 2 September 2024, whose 2025 has closed, sees 2026 before. After, she sees
// the Leave year to 1 September 2026 cut down to start after 2025 (ADR
// 0106), and then a whole one of her own. Nothing else in the suite reads
// Italy's Policy or giulia.

test("moves Italy's Policy to the Start date, and a Worker there sees a Leave year of her own", async ({
  page,
  browser,
}) => {
  const giulia = await pageAs(browser, "giulia");
  try {
    await giulia.page.setViewportSize({ width: 1280, height: 800 });
    await open(giulia.page, `${timeUrl}/my-time-off`);
    const years = giulia.page.getByRole("navigation", { name: "Leave years" });
    await expect(years).toContainText("1 Jan 2026 – 31 Dec 2026");

    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/policies/IT`);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const grid = page.getByRole("table", { name: "Italy Policy" });
    const starts = grid.getByRole("button", { name: /^Leave year starts: / });
    await expect(starts).toHaveAccessibleName(/1 January, from /);
    await starts.click();
    const setting = page.getByRole("dialog");
    await setting
      .getByRole("radio", { name: "By each Worker’s Start date" })
      .check();
    await expect(setting.getByRole("note")).toContainText(
      "This moves the Leave years of 1 Worker.",
    );
    await setting.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // As the server keeps it, not as the dialog left it.
    await open(page, `${timeUrl}/policies/IT`);
    await expect(starts).toHaveAccessibleName(
      "Leave year starts: On each Worker’s Start date",
    );

    await open(giulia.page, `${timeUrl}/my-time-off`);
    await expect(years).toContainText("1 Jan 2025 – 1 Sep 2026");
    await expect(
      giulia.page.getByText(
        "Your Leave year goes by your Start date, 2 Sep 2024",
      ),
    ).toBeVisible();
    await expect(
      giulia.page
        .getByRole("region", { name: "Balances" })
        .getByRole("listitem")
        .filter({ hasText: "Annual leave" })
        .filter({ hasText: "1 Jan 2026 – 1 Sep 2026" }),
      // 244 of 365 days of 25: 16.7, rounded up.
    ).toContainText("17 days left of 17 days");

    await giulia.page.getByRole("link", { name: "Next Leave year" }).click();
    await expect(years).toContainText("2 Sep 2026 – 1 Sep 2027");
  } finally {
    await giulia.context.close();
  }
});
