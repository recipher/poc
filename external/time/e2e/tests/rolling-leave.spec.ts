import { timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Leave in a Rolling period (ADR 0103) on the suite's fixed today, Monday
// 15 June 2026: alice, the Administrator, adds Finland's Policy, which the
// seed leaves unmade, and counts Carer's leave there per Rolling period, 2
// days back from each day taken. Then aino, Unallocated in Finland, with
// no Time off, asks for 3. Nothing else in the suite reads Finland's Policy
// or aino.

const type = "Carer’s leave";

test("sets a Rolling period on Finland's Policy and reads it back, and a Worker there sees its card and is warned of going over", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/policies/FI`);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  const grid = page.getByRole("table", { name: "Finland Policy" });
  await grid.getByRole("button", { name: /^Carer’s leave: / }).click();
  const setting = page.getByRole("dialog");
  await setting.getByRole("radio", { name: /^Per Rolling period/ }).check();
  await setting.getByRole("spinbutton", { name: "Allowance" }).fill("2");
  await setting
    .getByRole("spinbutton", { name: "Rolling period’s length" })
    .fill("12");
  await setting.getByRole("combobox", { name: "Rolling period runs" }).click();
  await page.getByRole("option", { name: "back from each day taken" }).click();
  await expect(setting).toContainText(
    "A day taken on 10 Mar 2027 is counted with everything taken since 11 Mar 2026.",
  );
  await setting.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // As the server keeps it, not as the dialog left it.
  await open(page, `${timeUrl}/policies/FI`);
  await expect(
    grid.getByRole("button", { name: /^Carer’s leave: / }),
  ).toContainText("2 days in any 12 months");

  const aino = await pageAs(browser, "aino");
  try {
    await aino.page.setViewportSize({ width: 1280, height: 800 });
    await open(aino.page, `${timeUrl}/my-time-off`);
    const card = aino.page
      .getByRole("region", { name: "Balances" })
      .getByRole("listitem", { name: type });
    await expect(card).toContainText("2 days left of 2 days");
    await expect(card).toContainText("Today, in any 12 months");

    // Three Working days, Monday 22 to Wednesday 24 June.
    await aino.page
      .getByRole("button", { name: /^Monday 22 June 2026:/ })
      .click();
    await aino.page
      .getByRole("button", { name: /^Wednesday 24 June 2026:/ })
      .click();
    const asking = aino.page.getByRole("form", { name: "Time off" });
    await asking.getByRole("combobox", { name: "Type" }).click();
    await aino.page.getByRole("option", { name: type }).click();
    const counts = asking.getByRole("region", { name: "What it counts" });
    await expect(counts).toContainText(
      "On 22 Jun 2026, 2 days could be taken.",
    );
    await expect(asking).toContainText(
      "1 day over the 2 days given in any 12 months: 24 Jun 2026.",
    );
    // Warned, never refused.
    await asking.getByRole("button", { name: "Request leave" }).click();

    await expect(card).toContainText("1 day over");
    await expect(card).toContainText("3 days awaiting a decision");
  } finally {
    await aino.context.close();
  }
});
