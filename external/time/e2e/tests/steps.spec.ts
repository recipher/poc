import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Steps (ADR 0105) on the suite's fixed today, Monday 15 June 2026: alice,
// the Administrator, adds Norway's Policy, which the seed leaves unmade, and
// has Annual leave there grow from the Default Policy's 25 days, 1 more a
// year up to 30. Then nora, Unallocated in Norway, whose service counts from
// her Service date of 1 April 2022, reads her next Step. Nothing else in the
// suite reads Norway's Policy or nora.

const steps =
  "1 year · 26 days; 2 years · 27 days; 3 years · 28 days; 4 years · 29 days; 5 years · 30 days";

test("sets Steps on Norway's Policy, and a Worker there reads why her Allowance is what it is and her next Step", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/NO`);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const grid = page.getByRole("table", { name: "Norway Policy" });
  // By its start, as a cell's label ends with its marks.
  const row = grid.getByRole("button", { name: /^Annual leave’s Steps: / });
  await expect(row).toHaveAccessibleName("Annual leave’s Steps: None");
  await row.click();
  const setting = page.getByRole("dialog");
  await expect(setting).toContainText(
    "A Worker has 25 days until the first Step.",
  );
  await setting.getByRole("button", { name: /^Fill in from a rule/ }).click();
  const rule = setting.getByRole("group", { name: "Rule" });
  await rule.getByRole("spinbutton", { name: "Up to" }).fill("30");
  await rule.getByRole("button", { name: "Fill in the Steps" }).click();
  await expect(
    setting.getByRole("list", { name: "Steps" }).getByRole("listitem"),
  ).toHaveCount(5);
  await expect(
    setting.getByRole("radio", { name: "For the whole of that Leave year" }),
  ).toBeChecked();
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // As the server keeps it, not as the dialog left it.
  await open(page, `${timeUrl}/policies/NO`);
  for (const step of steps.split("; ")) await expect(row).toContainText(step);
  await expect(row).toContainText("Counts for the Leave year it’s reached in");

  const nora = await pageAs(browser, "nora");
  try {
    await nora.page.setViewportSize({ width: 1280, height: 800 });
    await open(nora.page, `${timeUrl}/my-time-off`);
    const card = nora.page
      .getByRole("region", { name: "Balances" })
      .getByRole("listitem")
      .filter({ hasText: "Annual leave" });
    await expect(card).toContainText("29 days left of 29 days");
    await expect(card).toContainText(
      "29 days at 4 years’ service · 30 days from 1 Jan 2027",
    );

    await card.getByRole("button", { name: /^Annual leave/ }).click();
    const why = nora.page.getByRole("dialog");
    await expect(why).toContainText(
      "Your Allowance is 29 days because you reached 4 years’ service on 1 Apr 2026, and it counts for the whole of this Leave year.",
    );
    await expect(why).toContainText(
      "Service counts from 1 Apr 2022, before the Start date.",
    );
  } finally {
    await nora.context.close();
  }
});
