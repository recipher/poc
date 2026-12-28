// `npm run hourly-job`: runs `FilesHourlyJob`'s run once, by hand, on the
// local database and bucket alone, whatever stage you're on. `npm run
// hourly-job -- 2033-01-05` runs it as at noon on that day, to watch things
// end: it deletes what would have had its time by then for good. `sst dev`
// never runs it itself.
import { writerPaused } from "@poc/auth/maintenance";
import { roleConnection } from "@poc/db/local/constants";
import { isDate } from "@poc/ui/lib/date";

import { storedFiles } from "../app/data/stored-files.server.ts";
import { devBucket, localStorageLink } from "../storage/constants.ts";
import { hourlyJob } from "./hourly-job.ts";
import { files } from "./local.ts";
import { retentionRole } from "./retention-role.ts";

const [day] = process.argv.slice(2);
if (day !== undefined && !isDate(day)) {
  console.error("Give the day as 2033-01-05, or none for now.");
  process.exit(1);
}

try {
  await hourlyJob({
    connection: () => roleConnection(retentionRole.role, files.app),
    files: () => storedFiles(localStorageLink(devBucket)),
    paused: writerPaused("files"),
    now: () => (day ? new Date(`${day}T12:00:00Z`) : new Date()),
  })();
} catch {
  // The run has logged what failed.
  console.error(
    "Is it up to date? Run `npm run db:dev` and `npm run storage:up`, then run it again.",
  );
  process.exitCode = 1;
}
