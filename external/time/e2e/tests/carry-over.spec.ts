import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  e2eConnection,
  link,
  ownWorker,
  stubBusEnv,
  stubUrl,
  timeUrl,
  today,
  yearEndingWorker,
} from "../config.ts";
import { expect, open, test } from "../test.ts";

// Across a Leave year's end: Aoife Byrne's, Acme Construction's in Ireland,
// ended yesterday (14 June) with 7 of her 25 days of Annual leave left, and
// the seed leaves her Carry-over for the job. Under Acme in Ireland's rule,
// up to 5 carry over for 3 months, so after the job her new year's 25 has
// +5 carried, to use by 14 September, all in use by her Requested 6 to 10
// July. The job also reminds Sanne Visser, whose statutory carried days
// lapse after 30 June, inside the 28 days, with 1.5 of them unused: its one
// Event, which the spec looks for at the stub, as another spec's write may
// drain it first. Her extra days last to 2030, far outside it.
// No other spec touches Aoife, and none other runs the job.

const { id, name } = yearEndingWorker;

/** Time's own directory, where `npm run carry-over`'s script runs. */
const timeDir = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Runs the job as `npm run carry-over` does, but against the suite's
 * database, on its today, publishing to the stub's Bus, with the links
 * `sst shell` would hand it. Its output, or the failure's.
 */
async function runTheJob(): Promise<string> {
  const { stdout } = await promisify(execFile)(
    "npx",
    ["tsx", "db/carry-over-script.ts"],
    {
      cwd: timeDir,
      env: {
        ...process.env,
        TIME_TODAY: today,
        SST_RESOURCE_TimeDatabase: link(e2eConnection),
        ...stubBusEnv,
      },
    },
  );
  return stdout;
}

test("makes Aoife Byrne's Carry-over as her Leave year ends, shown in Team and in the Carry-overs view", async ({
  page,
}) => {
  /** The Workers of the `Carry-over expiring` Events the stub's Bus accepted. */
  const remindedAtTheStub = async () => {
    const accepted = await page.request.get(`${stubUrl}/__test/events`);
    expect(accepted.ok()).toBe(true);
    const events = (await accepted.json()) as {
      detailType: string;
      detail: { workerId: string };
    }[];
    return events
      .filter(({ detailType }) => detailType === "Carry-over expiring")
      .map(({ detail }) => detail.workerId);
  };

  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, `${timeUrl}/team/${id}`);
  const annual = page
    .getByRole("region", { name: "Balances" })
    .getByRole("listitem")
    .filter({ hasText: "Annual leave" });
  // Her new Leave year's 25, before anything's carried into it.
  await expect(annual).toContainText("20 days left of 25");
  await expect(annual).not.toContainText("Carried from");

  // The first run makes hers and sends Sanne's reminder.
  const first = await runTheJob();
  expect(first).toContain(`Reminded 1 Carry-overs on ${today}.`);
  await expect.poll(remindedAtTheStub).toEqual([ownWorker.id]);

  await open(page, `${timeUrl}/team/${id}`);
  await expect(annual).toContainText("25 days left of 30");
  await expect(annual).toContainText(
    "Carried from the year to 14 Jun 2026 all in use0 of 5 left",
  );
  await expect(annual).toContainText("This year’s25 of 25 left");

  await open(page, `${timeUrl}/entitlements?q=Aoife&view=carry-overs`);
  const row = page
    .getByRole("table", { name: "Carry-overs" })
    .getByRole("row", { name: `${name}, Annual leave` });
  await expect(row).toContainText("14 Sep");
  await expect(row).toContainText("all in use");

  // A second run finds nothing to make and no one to remind.
  const second = await runTheJob();
  expect(second).toContain(`Made 0 Carry-overs on ${today}.`);
  expect(second).toContain(`Reminded 0 Carry-overs on ${today}.`);
  expect(await remindedAtTheStub()).toEqual([ownWorker.id]);
});
