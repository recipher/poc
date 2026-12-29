import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// A Region Policy (ADR 0121) on the suite's fixed today, Monday 15 June 2026:
// alice, the Administrator, sets California's up, which the suite's seed
// leaves unmade, from its template, told first which Accounts it won't reach.
// elena, whose Account has no Policy in the United States, then has
// California's 40 hours of Sickness; tyler keeps the 3 days his Account,
// Fairway Lettings, gives across the United States. Nothing else in the suite
// reads California's Policy, Fairway's, elena or tyler.

test("adds California's Policy, sees which Account it doesn't reach, and only the other's Worker gets it", async ({
  page,
  browser,
}) => {
  const [elena, tyler] = [
    await pageAs(browser, "elena"),
    await pageAs(browser, "tyler"),
  ];
  const balancesOf = ({ page }: typeof elena) =>
    page.getByRole("region", { name: "Balances" }).getByRole("listitem");
  const sicknessOf = (worker: typeof elena) =>
    balancesOf(worker).filter({ hasText: "Sickness" });
  try {
    await open(elena.page, `${timeUrl}/my-time-off`);
    await expect(
      balancesOf(elena).filter({ hasText: "Annual leave" }),
    ).toBeVisible();
    await expect(sicknessOf(elena)).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${timeUrl}/policies`);
    await page.getByRole("button", { name: "Add a Policy" }).click();
    const adding = page.getByRole("dialog", { name: "Add a Policy" });
    await adding.getByRole("combobox", { name: "Country" }).click();
    await page.getByRole("option", { name: "United States" }).click();
    await adding.getByRole("combobox", { name: "State" }).click();
    await page.getByRole("option", { name: "California" }).click();
    // Whatever it's to say: Cobalt's own Prenatal leave is no trouble once
    // California's says nothing of it.
    const wontReach = adding.getByRole("note", {
      name: "Accounts it won’t reach",
    });
    await expect(wontReach).toContainText("Cobalt Facilities");
    await expect(wontReach).toContainText("Fairway Lettings");
    await adding.getByRole("button", { name: "Set it up" }).click();

    await expect(page).toHaveURL(`${timeUrl}/policies/set-up/US/regions/US-CA`);
    const setup = page.getByRole("main").last();
    await setup.getByRole("radio", { name: /^California’s template/ }).check();
    await setup.getByRole("button", { name: /^Review/ }).click();
    await expect(setup).toContainText("Fairway Lettings");
    await setup.getByRole("button", { name: "Add Policy" }).click();
    await expect(page).toHaveURL(`${timeUrl}/policies/US/regions/US-CA`);

    // As the server keeps it, not as its set-up left it.
    await open(page, `${timeUrl}/policies/US/regions/US-CA`);
    const hidden = page.getByRole("note", { name: "Hidden Types" });
    await expect(hidden).toContainText("Fairway Lettings");
    await expect(hidden).toContainText("Sickness");
    await expect(hidden).not.toContainText("Cobalt Facilities");

    await open(elena.page, `${timeUrl}/my-time-off`);
    await expect(sicknessOf(elena)).toContainText("40h left of 40h");
    await open(tyler.page, `${timeUrl}/my-time-off`);
    await expect(sicknessOf(tyler)).toContainText("3 days left of 3 days");
  } finally {
    await elena.context.close();
    await tyler.context.close();
  }
});
