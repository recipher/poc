// `npm run hourly-job`: runs `FilesHourlyJob`'s run once, by hand, on the
// local database and bucket alone, whatever stage you're on. `npm run
// hourly-job -- 2033-01-05` runs it as at noon on that day, to watch things
// end: it deletes what would have had its time by then for good. The reminders
// due by then go to the outbox, for Files' next write to publish. `sst dev`
// never runs it itself.
import { fileURLToPath } from "node:url";

import { writerPaused } from "@poc/auth/maintenance";
import { appConnection, roleConnection } from "@poc/db/local/constants";
import { fgaReader, fgaReaderLink, fgaUserLister } from "@poc/fga";
import { isDate } from "@poc/ui/lib/date";

import { storedFiles } from "../app/data/stored-files.server.ts";
import { localFgaLink } from "../infra/fga-link.ts";
import { devBucket, localStorageLink } from "../storage/constants.ts";
import { hourlyJob } from "./hourly-job.ts";
import { files } from "./local.ts";
import { retentionRole } from "./retention-role.ts";

/** The platform's checkout, two levels up, where its keys file is. */
const platform = fileURLToPath(new URL("../../..", import.meta.url));

const [day] = process.argv.slice(2);
if (day !== undefined && !isDate(day)) {
  console.error("Give the day as 2033-01-05, or none for now.");
  process.exit(1);
}

try {
  await hourlyJob({
    connection: () => roleConnection(retentionRole.role, files.app),
    appConnection: () => appConnection(files.app),
    lister: () =>
      fgaUserLister({
        client: fgaReader(
          fgaReaderLink({ FilesFga: localFgaLink(platform) }, "FilesFga")!,
        ),
      }),
    files: () => storedFiles(localStorageLink(devBucket)),
    paused: writerPaused("files"),
    now: () => (day ? new Date(`${day}T12:00:00Z`) : new Date()),
  })();
} catch {
  // The run has logged what failed.
  console.error(
    "Is it up to date? Run `npm run db:dev` and `npm run storage:up`, and `npm run fga:dev` at the platform's root, then run it again.",
  );
  process.exitCode = 1;
}
