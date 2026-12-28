// `npm run daily-job`: runs `EntitiesDailyJob`'s run once, by hand, under
// `sst shell`, which hands it the `EntitiesDatabase`, `Bus` and
// `EntitiesFgaWriter` links of your personal stage. `npm run daily-job --
// 2027-06-28` runs it as on that day, to watch memberships end or be
// announced: `sst dev` never runs it itself.
import { writerPaused } from "@poc/auth/maintenance";
import { isDate } from "@poc/ui/lib/date";
import { Resource } from "sst";

import { entitiesWriter } from "../app/lib/fga-writer.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import { dailyJob } from "./daily-job.ts";

const [day] = process.argv.slice(2);
if (day !== undefined && !isDate(day)) {
  console.error("Give the day as 2027-06-28, or none for today.");
  process.exit(1);
}

try {
  await dailyJob({
    connection: () => Resource.EntitiesDatabase,
    publisher,
    writer: entitiesWriter,
    paused: writerPaused("entities"),
    now: () => (day ? new Date(`${day}T12:00:00Z`) : new Date()),
  })();
} catch {
  // The run has logged what failed.
  console.error("Run it again: it does each thing once.");
  process.exitCode = 1;
}
