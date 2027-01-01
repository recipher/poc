import { holidaysUrl } from "../config.ts";
import { expect, open, test } from "../test.ts";

// The only spec that Syncs, since one Sync runs at a time: serially, and
// 2027, which the global setup didn't Sync.
test.describe.configure({ mode: "serial" });

test("an Administrator Syncs 2027 and watches it finish", async ({ page }) => {
  // The fake takes 1.5 s per call in Isolation, and the page reloads every 2 s.
  test.setTimeout(120_000);
  await open(page, holidaysUrl);
  await page.getByRole("link", { name: "Sync", exact: true }).click();
  await expect(page).toHaveURL(/\/sync$/);
  // The page opens at the current year, which choosing again wouldn't change.
  await open(page, `${holidaysUrl}/sync?year=2026`);

  const sync = page.getByRole("region", {
    name: "Sync Holidays",
    exact: true,
  });
  await sync.getByRole("combobox", { name: "Year" }).click();
  await page.getByRole("option", { name: "2027" }).click();
  await expect(page).toHaveURL(/[?&]year=2027\b/);
  await expect(sync).toContainText("2027 has never been Synced.");

  await sync.getByRole("button", { name: "Sync", exact: true }).click();
  await expect(page.getByText("2027’s Sync started")).toBeVisible();

  // It runs: Sync is held back, and its card shows how far it's got.
  const running = sync.getByRole("region", { name: "Running Sync" });
  await expect(running).toContainText("Started by Alice Martin");
  await expect(
    running.getByRole("progressbar", { name: "Countries done" }),
  ).toBeVisible();
  await expect(
    sync.getByRole("button", { name: "Sync", exact: true }),
  ).toBeDisabled();
  await expect(sync).toContainText(
    "2027’s Sync is running; you can start another once it finishes.",
  );

  // It finishes, and the page stops reloading with its counts.
  await expect(running).toHaveCount(0, { timeout: 90_000 });
  const latest = sync.getByRole("region", { name: "2027’s latest Sync" });
  await expect(latest).toHaveText(
    /^2027 has \d+ Holidays\. 27 added, 0 updated, 0 dropped, 0 kept as changed by hand$/,
  );
  const row = sync
    .getByRole("table", { name: "Years" })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: "2027" }) });
  await expect(row).toContainText("Synced");
  await expect(
    sync.getByRole("button", { name: "Sync", exact: true }),
  ).toBeEnabled();
});
