// `npm run tool`: runs one of Track's Tools as a given User, without the
// Shell (the platform's `@poc/tools` README, "Running a Tool by hand"):
//
//   npm run tool -- find_pay_runs '{"overdue":true}' --as alice@example.com
//
// It reads the local `track` database as `track_app` and asks the
// local OpenFGA's `dev` store, as `npm run dev` does, from the platform's
// keys file at the repo root, so it needs `npm run db:dev` here and `npm
// run fga:dev` there to have run. It publishes no Events.
import { fileURLToPath } from "node:url";

import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { memoryPublisher } from "@poc/events/server";
import { fgaAsker, fgaReader, fgaReaderLink } from "@poc/fga";
import { runToolScript } from "@poc/tools/script";

import { createTrackData } from "../app/data/track.server.ts";
import { slug } from "../app/lib/slug.ts";
import { trackTools } from "../app/tools/index.ts";
import { localFgaLink } from "../infra/fga-link.ts";
import type { DB } from "./types.ts";

const db = createDb<DB>(appConnection(slug), { max: 1 });

/** The platform's checkout, two levels up, where its keys file is. */
const platform = fileURLToPath(new URL("../../..", import.meta.url));

try {
  process.exitCode = await runToolScript({
    slug,
    tools: trackTools,
    argv: process.argv.slice(2),
    // Read once a Tool is run, so the usage needs no keys file.
    asker: (email) =>
      fgaAsker({
        client: fgaReader(
          fgaReaderLink({ TrackFga: localFgaLink(platform) }, "TrackFga")!,
        ),
        email,
      }),
    context: (user, asker) => ({
      // Tools only read: nothing is published.
      track: createTrackData(db, { user, asker, publisher: memoryPublisher() }),
      asker,
    }),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
