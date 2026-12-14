import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { e2eConnection, link, stubBusEnv, today } from "../config.ts";
import { expect, test } from "../test.ts";

// The Timesheet reminders (ADR 0079), journey 4 of #760: the seed leaves
// each Required Worker (Íñigo Fernández and Sanne Visser among them) two
// days Missing in the 7 before the suite's today, and one older. The job,
// run at 12:05 UTC on today, reminds each of them once, one `Timesheet
// missing` apiece, to the stub's Bus; a second run reminds nobody. It
// changes nothing a page shows, and no other spec runs the job.

/** Time's own directory, where `npm run timesheet-reminders`' script runs. */
const timeDir = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Runs the job as `npm run timesheet-reminders` does, but against the
 * suite's database, at 12:05 UTC on its today, publishing to the stub's
 * Bus, with the links `sst shell` would hand it. Its output.
 */
async function runTheJob(): Promise<string> {
  const { stdout } = await promisify(execFile)(
    "npx",
    ["tsx", "db/timesheet-reminder-script.ts"],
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

test("reminds each Required Worker once of their Missing days, then nobody", async () => {
  const first = await runTheJob();
  const reminded = Number(
    /Reminded (\d+) Workers of Missing days on (\d{4}-\d{2}-\d{2})\./.exec(
      first,
    )?.[1],
  );
  // Íñigo and Sanne at least: other specs' Required Workers are reminded too.
  expect(reminded).toBeGreaterThanOrEqual(2);
  expect(first).toContain(
    `Reminded ${reminded} Workers of Missing days on ${today}.`,
  );
  // One apiece, which the stub's Bus accepts, or the run fails. A write
  // elsewhere in the suite may drain one first, so at most that many here.
  const published = Number(/, (\d+) Timesheet missing[,.]/.exec(first)?.[1]);
  expect(published).toBeGreaterThan(0);
  expect(published).toBeLessThanOrEqual(reminded);

  // A second run finds no day not yet reminded.
  const second = await runTheJob();
  expect(second).toContain(`Reminded 0 Workers of Missing days on ${today}.`);
  expect(second).not.toContain("Timesheet missing");
});
