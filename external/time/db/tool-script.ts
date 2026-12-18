// `npm run tool`: runs one of Time's Tools as a given User, without the
// Shell (the platform's `packages/tools/README.md`, "Running a Tool by
// hand"):
//
//   npm run tool -- get_my_time_off '{}' --as sannevisser@recipher.co.uk
//
// It reads the local `time` database as `time_app` and asks the local
// OpenFGA's `dev` store, so it needs `npm run db:dev` here and the
// platform's `npm run fga:dev` to have run. Today is `TIME_TODAY` when
// it's set, as a dev server's. It writes no Events.
import { fileURLToPath } from "node:url";

import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { memoryPublisher } from "@poc/events/server";
import { fgaAsker, fgaReader, fgaReaderLink } from "@poc/fga";
import { runToolScript } from "@poc/tools/script";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { slug } from "../app/lib/slug.ts";
import { localTodayOf } from "../app/lib/today.server.ts";
import { timeTools } from "../app/tools/index.ts";
import { localFgaLink } from "../infra/fga-link.ts";
import type { DB } from "./types.ts";

/** The platform's checkout, whose keys file names the local `dev` store. */
const platform = fileURLToPath(new URL("../../..", import.meta.url));

/** The local `dev` store, as `sst dev` links it: `TimeFga`. */
function localFga() {
  const link = fgaReaderLink({ TimeFga: localFgaLink(platform) }, "TimeFga");
  if (!link) throw new Error("TimeFga isn't linked");
  return link;
}

const db = createDb<DB>(appConnection(slug), { max: 1 });

try {
  process.exitCode = await runToolScript({
    slug,
    tools: timeTools,
    argv: process.argv.slice(2),
    // Read once a Tool is run, so the usage needs no keys file.
    asker: (email) => fgaAsker({ client: fgaReader(localFga()), email }),
    context: (user, asker) => ({
      user,
      asker,
      today: localTodayOf(),
      time: createTimeData(db),
      // Tools only read: nothing is published.
      policies: createPoliciesData(db, user, memoryPublisher()),
      timeOff: createTimeOffData(db, user, memoryPublisher()),
    }),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
