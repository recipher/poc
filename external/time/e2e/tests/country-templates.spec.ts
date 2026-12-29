import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Adopting a Country template (ADR 0120) on the suite's fixed today, Monday
// 15 June 2026: alice, the Administrator, sets Estonia's Policy up, which the
// suite's seed leaves unmade, from Estonia's template, and reads it back.
// kadri, Unallocated in Estonia since 8 January 2024, whose 2025 has closed,
// sees the Default Policy's 25 days before, and after them Estonia's 28
// calendar days, which leave out Holidays. Nothing else in the suite reads
// Estonia's Policy or kadri.

test("adopts Estonia's template, and a Worker there sees what it gives on her Balance", async ({
  page,
  browser,
}) => {
  const kadri = await pageAs(browser, "kadri");
  try {
    await kadri.page.setViewportSize({ width: 1280, height: 800 });
    await open(kadri.page, `${timeUrl}/my-time-off`);
    const annual = kadri.page
      .getByRole("region", { name: "Balances" })
      .getByRole("listitem")
      .filter({ hasText: "Annual leave" });
    await expect(annual).toContainText("25 days left of 25 days");

    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/policies`);
    await page.getByRole("button", { name: "Add a Policy" }).click();
    const adding = page.getByRole("dialog", { name: "Add a Policy" });
    await adding.getByRole("combobox", { name: "Country" }).click();
    await page.getByRole("option", { name: "Estonia" }).click();
    await adding.getByRole("button", { name: "Set it up…" }).click();

    const wizard = page.getByRole("dialog", {
      name: "Set up the Estonia Policy",
    });
    await wizard.getByRole("radio", { name: /^Estonia’s template/ }).check();
    await expect(wizard).toContainText("Nobody has reviewed this legally.");
    await expect(
      wizard.getByRole("list", { name: "Sources" }).getByRole("link"),
    ).toHaveAttribute("href", /^https:\/\/www\.riigiteataja\.ee\//);
    await expect(
      wizard.getByRole("list", { name: "What to do for each Worker" }),
    ).toContainText("Is under 18");

    await wizard.getByRole("button", { name: "Review" }).click();
    await expect(wizard).toContainText(
      "It reaches 1 Worker as soon as it’s added.",
    );
    await wizard.getByRole("button", { name: "Add Policy" }).click();
    await expect(page).toHaveURL(`${timeUrl}/policies/EE`);

    // As the server keeps it, not as the wizard left it.
    await open(page, `${timeUrl}/policies/EE`);
    await expect(
      page
        .getByRole("table", { name: "Estonia Policy" })
        .getByRole("button", { name: /^Annual leave: / }),
    ).toHaveAccessibleName(/^Annual leave: 28 calendar days a year/);
    await open(page, `${timeUrl}/policies/EE?view=template`);
    await expect(
      page.getByRole("region", { name: "Estonia’s template" }),
    ).toContainText("Nothing differs from Estonia’s template.");
    // The first of them, on the last page: its Types and settings came after.
    await open(page, `${timeUrl}/policies/EE?view=changes&changes-page=9`);
    await expect(page.getByRole("list", { name: "Changes" })).toContainText(
      "Estonia’s template, version 1",
    );

    await open(kadri.page, `${timeUrl}/my-time-off`);
    await expect(annual).toContainText(
      "28 calendar days left of 28 calendar days",
    );
  } finally {
    await kadri.context.close();
  }
});
