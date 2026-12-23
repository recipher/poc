import { announced, stubUrl, trackUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// The happy path of who sees what (ADRs 0062, 0035): a Schedule announced
// (`e2e/database.ts`), an Administrator completing and blocking its
// Milestones, and a Payroll manager of its Account, paula, seeing the
// result read-only, without the reason. The only spec that moves a
// Milestone, so it runs alone against the announced Pay run.

const [inputs, approved] = announced.milestones;
const reason = "Waiting on the client's bank details";

test("an Administrator's progress shows to a Payroll manager read-only, without the reason", async ({
  page,
  browser,
}) => {
  // alice, an Administrator, opens the announced Pay run from the list.
  await open(page, `${trackUrl}/pay-runs`);
  await page
    .getByRole("list", { name: "Pay runs" })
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
  await expect(milestones.getByText(reason)).toBeVisible();

  // paula, a Payroll manager of the Pay run's Account, in a browser of
  // her own.
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    const signedIn = await context.request.post(`${stubUrl}/__test/session`, {
      data: { user: "paula" },
    });
    expect(signedIn.ok()).toBe(true);
    const paula = await context.newPage();
    await open(paula, `${trackUrl}/pay-runs`);
    const row = paula
      .getByRole("list", { name: "Pay runs" })
      .getByRole("link")
      .filter({ hasText: announced.payGroup.name });
    await expect(row).toContainText("Blocked");
    await row.click();

    const seen = paula.getByRole("table", { name: "Milestones" });
    await expect(seen.getByRole("row")).toHaveCount(4);
    await expect(seen.getByRole("row").nth(1)).toContainText("Completed");
    await expect(seen.getByRole("row").nth(2)).toContainText("Blocked");
    // Read-only: no state menus, no reason, no Author, no Notes or Changes.
    await expect(seen.getByRole("button")).toHaveCount(0);
    await expect(seen.getByRole("columnheader")).toHaveText([
      "Milestone",
      "Planned",
      "State",
      "Completed",
    ]);
    await expect(paula.getByText(reason)).toHaveCount(0);
    await expect(paula.getByText(/, by /)).toHaveCount(0);
    await expect(
      paula.getByRole("navigation", { name: "Pay run" }).getByRole("link"),
    ).toHaveText(["Milestones"]);
  } finally {
    await context.close();
  }
});
