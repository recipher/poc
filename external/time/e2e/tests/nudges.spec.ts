import { askingWorker, timeUrl } from "../config.ts";
import { expect, open, pageAs, test } from "../test.ts";

// Nudges with no AWS (ADR 0068): a write's `Time off added` goes to the
// stub's Bus, whose forwarder step publishes `{ kind: "worker", id }` on
// Time's topic on the stub's broker (`e2e/nudges.ts`), and Team's list,
// listening, revalidates with no reload. Nothing replays a Nudge, so the
// list waits until it hears them before kenji asks.

test.use({ user: "tom" });

/** How long a write may take to show on the other page. */
const nudged = { timeout: 10_000 };

test("tom's Team shows Kenji's request to decide as soon as he asks, without a reload", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/team`);
  await expect(page.locator(":root")).toHaveAttribute(
    "data-nudges",
    "connected",
    nudged,
  );
  await page.evaluate(() => {
    (window as { unreloaded?: boolean }).unreloaded = true;
  });
  const row = page
    .getByRole("region", { name: "Team" })
    .getByRole("link", { name: new RegExp(askingWorker.name) });
  await expect(row).toBeVisible();
  await expect(row.getByText(/to decide/)).toHaveCount(0);

  // Kenji, in Japan, asks for Monday 7 to Wednesday 9 September.
  const kenji = await pageAs(browser, "kenji");
  try {
    await open(kenji.page, `${timeUrl}/my-time-off`);
    const day = (name: string) =>
      kenji.page.getByRole("button", { name: new RegExp(`^${name}:`) });
    await day("Monday 7 September 2026").click();
    await day("Wednesday 9 September 2026").click();
    const asking = kenji.page.getByRole("form", { name: "Time off" });
    await asking.getByRole("combobox", { name: "Type" }).click();
    await kenji.page.getByRole("option", { name: "Annual leave" }).click();
    await asking.getByRole("button", { name: "Request leave" }).click();
    await expect(
      kenji.page.getByRole("button", {
        name: "Monday 7 September 2026: Working day, Annual leave (Requested)",
      }),
    ).toBeVisible();
  } finally {
    await kenji.context.close();
  }

  await expect(row.getByText("1 to decide")).toBeVisible(nudged);
  expect(
    await page.evaluate(() => (window as { unreloaded?: boolean }).unreloaded),
  ).toBe(true);
});
