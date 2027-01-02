import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Leave in calendar days (ADR 0119) on the suite's fixed today, Monday 15
// June 2026: alice, the Administrator, adds Brazil's Policy, which the seed
// leaves unmade, and has Annual leave there count every day except Holidays.
// Then bruna, Unallocated in São Paulo with no Time off, asks for Friday 4 to
// Friday 11 September, across Independence Day on Monday the 7th. Nothing
// else in the suite reads Brazil's Policy or bruna.

test("sets a Day count on Brazil's Policy, and a Worker there isn't charged for a Holiday inside her leave", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/BR`);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const annual = page
    .getByRole("table", { name: "Brazil Policy" })
    .getByRole("button", { name: /^Annual leave: / });
  await annual.click();
  const setting = page.getByRole("dialog");
  await setting.getByRole("radio", { name: /^Per Leave year/ }).check();
  await setting.getByRole("radio", { name: /^Calendar days/ }).check();
  await setting
    .getByRole("radio", { name: "Every day except Holidays", exact: true })
    .check();
  await setting.getByRole("spinbutton", { name: "Allowance" }).fill("30");
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // As the server keeps it, not as the dialog left it.
  await open(page, `${timeUrl}/policies/BR`);
  await expect(annual).toHaveAccessibleName(
    /^Annual leave: 30 calendar days a year.*counting every day except Holidays/,
  );

  const bruna = await pageAs(browser, "bruna");
  try {
    await bruna.page.setViewportSize({ width: 1280, height: 800 });
    await open(bruna.page, `${timeUrl}/my-time-off`);
    const card = bruna.page
      .getByRole("region", { name: "Balances" })
      .getByRole("listitem")
      .filter({ hasText: "Annual leave" });
    await expect(card).toContainText(
      "30 calendar days left of 30 calendar days",
    );

    await bruna.page
      .getByRole("button", { name: /^Friday 4 September 2026:/ })
      .click();
    await bruna.page
      .getByRole("button", { name: /^Friday 11 September 2026:/ })
      .click();
    const asking = bruna.page.getByRole("form", { name: "Time off" });
    await asking.getByRole("combobox", { name: "Type" }).click();
    await bruna.page.getByRole("option", { name: "Annual leave" }).click();
    const counts = asking.getByRole("region", { name: "What it counts" });
    // Eight days as entered, the weekend among them, but for the Holiday.
    await expect(counts).toContainText(
      "Counts 7 calendar days, every day except Holidays",
    );
    await expect(counts).toContainText(
      "Not counted: Independence Day (Holiday)",
    );
    await expect(counts).toContainText(
      "Stops short of days you don’t work: Sat 12 Sep and Sun 13 Sep just after it.",
    );
    await asking.getByRole("button", { name: "Request Leave" }).click();

    await expect(card).toContainText(
      "23 calendar days left of 30 calendar days",
    );
    await expect(card).toContainText("7 awaiting a decision");
  } finally {
    await bruna.context.close();
  }
});
