import { announced, seededPayRun, trackUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// The happy path of who sees what (ADRs 0062, 0035): a Schedule announced
// (`e2e/database.ts`), an Administrator completing and blocking its
// Milestones, and a Payroll manager of its Account, paula, and a member of an
// Account team that covers it, adam (ADR 0123), each seeing the result
// read-only, without the reason. The only spec that moves a
// Milestone, so it runs alone against the announced Pay run.

const [inputs, approved] = announced.milestones;
const reason = "Waiting on the client's bank details";

test("an Administrator's progress shows to a Payroll manager and an Account team member read-only, without the reason", async ({
  page,
  browser,
}) => {
  // alice, an Administrator, opens the announced Pay run from the list.
  await open(page, `${trackUrl}/pay-runs?view=active`);
  await page
    .getByRole("region", { name: "Pay runs", exact: true })
    .getByRole("link")
    .filter({ hasText: announced.payGroup.name })
    .click();
  const milestones = page.getByRole("table", { name: "Milestones" });
  await expect(milestones).toBeVisible();

  // Completes the first Milestone.
  await expect(async () => {
    await milestones
      .getByRole("button", { name: `State of ${inputs}` })
      .click();
    await page
      .getByRole("menuitemradio", { name: "Completed" })
      .click({ timeout: 1000 });
  }).toPass();
  await expect(
    milestones.getByRole("button", { name: `State of ${inputs}` }),
  ).toHaveText(/Completed/);

  // Blocks the second, with a reason.
  await expect(async () => {
    await milestones
      .getByRole("button", { name: `State of ${approved}` })
      .click();
    await page
      .getByRole("menuitemradio", { name: /^Blocked/ })
      .click({ timeout: 1000 });
  }).toPass();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill(reason);
  await dialog.getByRole("button", { name: "Mark Blocked" }).click();
  // Here too, as only a browser has the copies of `@poc/ui` Vite serves it.
  await expect(
    page.getByRole("status").filter({ hasText: `Marked ${approved} Blocked` }),
  ).toBeVisible();
  await expect(milestones.getByText(reason)).toBeVisible();

  for (const user of ["paula", "adam"] as const) {
    const { context, page: theirs } = await pageAs(browser, user);
    await open(theirs, `${trackUrl}/pay-runs?view=active`);
    // Another Account's, which alice lists too.
    await expect(theirs.getByText(seededPayRun.payGroupName)).toHaveCount(0);
    const row = theirs
      .getByRole("region", { name: "Pay runs", exact: true })
      .getByRole("link")
      .filter({ hasText: announced.payGroup.name });
    await expect(row).toContainText("Blocked");
    await row.click();

    const seen = theirs.getByRole("table", { name: "Milestones" });
    await expect(seen.getByRole("row")).toHaveCount(4);
    await expect(seen.getByRole("row").nth(1)).toContainText("Completed");
    await expect(seen.getByRole("row").nth(2)).toContainText("Blocked");
    // Read-only: no state menus, no reason, no Author, no Notes or Changes.
    await expect(seen.getByRole("button")).toHaveCount(0);
    await expect(seen.getByRole("columnheader")).toHaveText([
      "Milestone",
      "Parties",
      "Planned",
      "State",
      "Completed",
    ]);
    await expect(theirs.getByText(reason)).toHaveCount(0);
    await expect(theirs.getByText(/, by /)).toHaveCount(0);
    await expect(
      theirs.getByRole("navigation", { name: "Pay run" }).getByRole("link"),
    ).toHaveText(["Milestones"]);
    await context.close();
  }
});
