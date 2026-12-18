// `npm run tool`: runs one of Holidays' Tools as a given User, without the
// Shell (the platform's `@poc/tools` README, "Running a Tool by hand"):
//
//   npm run tool -- find_holidays '{"country":"CO","from":"2026-12-18"}' --as alice@example.com
//
// It reads the local `holidays` database as `holidays_app` and asks the
// local OpenFGA's `dev` store, from the platform's keys file two levels up,
// so it needs `npm run db:dev` here and `npm run fga:dev` in the platform's
// checkout to have run. It writes nothing. Runs under `tsx`.
import { fileURLToPath } from "node:url";

import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { fgaAsker, fgaReader, fgaReaderLink } from "@poc/fga";
import { runToolScript } from "@poc/tools/script";

import { createHolidaysData } from "../app/data/holidays.server.ts";
import { slug } from "../app/lib/slug.ts";
import { holidaysTools } from "../app/tools/index.ts";
import { localFgaLink } from "../infra/fga-link.ts";
import type { DB } from "./types.ts";

const platform = fileURLToPath(new URL("../../..", import.meta.url));
const db = createDb<DB>(appConnection(slug), { max: 1 });

try {
  process.exitCode = await runToolScript({
    slug,
    tools: holidaysTools,
    argv: process.argv.slice(2),
    // Read once a Tool is run, so the usage needs no keys file.
    asker: (email) =>
      fgaAsker({
        // As `infra/fga.ts` links it under `sst dev`.
        client: fgaReader(
          fgaReaderLink(
            { HolidaysFga: localFgaLink(platform) },
            "HolidaysFga",
          )!,
        ),
        email,
      }),
    // Tools only read: nothing is launched or published.
    context: (user, asker) => ({
      holidays: createHolidaysData(db, user),
      asker,
    }),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
