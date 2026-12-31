import { seededPayRun, trackUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Nudges with no AWS (ADR 0068): a Milestone moved in one session sends
// `Milestone changed` to the stub's Bus, whose forwarder step publishes
// `{ kind: "pay-run", id }` on Track's topic on the stub's broker
// (`e2e/nudges.ts`), and the Pay run's page open in another, listening,
// revalidates with no reload. Nothing replays a Nudge, so the page waits
// until it hears them before the other session writes.

/** How long a write may take to show on the other page. */
const nudged = { timeout: 10_000 };

test("a Milestone moved in one session shows on the Pay run's page open in another, without a reload", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${trackUrl}/pay-runs?view=active`);
  await page
    .getByRole("link", { name: new RegExp(seededPayRun.payGroupName) })
    .click();
  const milestones = page.getByRole("table", { name: "Milestones" });
  await expect(milestones).toBeVisible();
  await expect(page.locator(":root")).toHaveAttribute(
    "data-nudges",
    "connected",
    nudged,
  );
  await page.evaluate(() => {
    (window as { unreloaded?: boolean }).unreloaded = true;
  });
  const inputsDue = page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "Inputs due" }) });
  await expect(inputsDue).toContainText("Pending");

  const other = await pageAs(browser, "alice");
  try {
    await open(other.page, page.url());
    const state = other.page.getByRole("button", {
      name: "State of Inputs due",
    });
    await expect(async () => {
      await state.click();
      await expect(other.page.getByRole("menu")).toBeVisible({
        timeout: 1000,
      });
    }).toPass();
    await other.page
      .getByRole("menuitemradio", { name: "In progress" })
      .click();
    await expect(state).toContainText("In progress");
  } finally {
    await other.context.close();
  }

  await expect(inputsDue).toContainText("In progress", nudged);
  expect(
    await page.evaluate(() => (window as { unreloaded?: boolean }).unreloaded),
  ).toBe(true);
});
