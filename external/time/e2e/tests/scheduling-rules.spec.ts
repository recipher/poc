import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Scheduling rules (ADR 0099): alice, the Administrator, sets Denmark's
// on Annual leave in Denmark's Policy, which the database setup adds
// setting nothing: 3 weeks in one go between 1 May and 30 September, 4
// weeks in the Leave year, at least 1 week in one Block, 3 months' notice
// for the 3 weeks and 1 month otherwise. Then freja, Unallocated in
// Denmark, with nothing booked, reads both Requirements on her Balance
// card. Nothing else in the suite
// reads Denmark's Policy or freja.

const summer = "3 weeks in one go between 1 May and 30 Sep";
const total = "4 weeks in the Leave year";

test("sets Denmark's Scheduling rules on its Policy, and a Worker there reads the Requirements on her Balance card", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/DK`);

  const grid = page.getByRole("table", { name: "Denmark Policy" });
  await grid
    .getByRole("button", { name: /^Annual leave’s Scheduling rules/ })
    .click();
  const rules = page.getByRole("dialog");
  await rules.getByRole("button", { name: "Add a Requirement" }).click();
  await rules.getByRole("spinbutton", { name: "Requirement length" }).fill("3");
  await rules.getByRole("checkbox", { name: "Between" }).check();
  await rules.getByRole("combobox", { name: "To month" }).click();
  await page.getByRole("option", { name: "September" }).click();
  await rules.getByRole("combobox", { name: "To day" }).click();
  await page.getByRole("option", { name: "30", exact: true }).click();
  await expect(rules.getByText(summer, { exact: true })).toBeVisible();

  await rules.getByRole("combobox", { name: "Kind of Requirement" }).click();
  await page.getByRole("option", { name: "In total" }).click();
  await rules.getByRole("button", { name: "Add a Requirement" }).click();
  await expect(rules.getByText(total, { exact: true })).toBeVisible();

  const addLimit = async (kind: string) => {
    await rules.getByRole("combobox", { name: "Kind of Limit" }).click();
    await page.getByRole("option", { name: kind }).click();
    await rules.getByRole("button", { name: "Add a Limit" }).click();
  };
  await addLimit("Shortest Block");
  await addLimit("Notice");
  await rules.getByRole("spinbutton", { name: "Notice length" }).fill("3");
  await rules.getByRole("combobox", { name: "Notice for" }).click();
  await page.getByRole("option", { name: summer }).click();
  await addLimit("Notice");
  await expect(
    rules.getByText(
      "3 months’ notice for the 3 weeks between 1 May and 30 Sep",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    rules.getByText("1 month’s notice otherwise", { exact: true }),
  ).toBeVisible();
  await rules.getByRole("button", { name: "Save" }).click();

  await expect(
    grid.getByRole("button", {
      name: `Annual leave’s Scheduling rules: ${summer}; ${total}; At least 1 week in one Block; 3 months’ notice for the 3 weeks between 1 May and 30 Sep; 1 month’s notice otherwise`,
    }),
  ).toBeVisible();

  const freja = await pageAs(browser, "freja");
  try {
    await open(freja.page, `${timeUrl}/my-time-off`);
    await expect(
      freja.page
        .getByRole("region", { name: "Balances" })
        .getByRole("list", { name: "Annual leave’s Requirements" })
        .getByRole("listitem"),
    ).toHaveText([`${summer}: not yet booked`, `${total}: not yet booked`]);
  } finally {
    await freja.context.close();
  }
});
