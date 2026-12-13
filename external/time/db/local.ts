import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { localSeed } from "./seed.ts";

/**
 * Time's database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `time`, owned by the `time` role, which
 * Time connects to as `time_app`.
 */
export const time: LocalApp = {
  app: "time",
  migrations,
  seed: localSeed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    // Worker and Account decide a Copy's values, and their Events carry
    // only Countries they know. A Country-year holds Holidays' snapshot list.
    columns: {
      "worker_copies.country": "Country",
      "account_copies.country": "Country",
      "account_copies.closures":
        "ColumnType<Closure[], string | undefined, string>",
      "account_copies.worked_holidays":
        "ColumnType<string[], string | undefined, string>",
      "holiday_country_years.holidays":
        "ColumnType<SnapshotHoliday[], string, string>",
    },
    imports: {
      Closure: "@poc/events#Closure",
      Country: "@poc/ui/lib/countries#Country",
      SnapshotHoliday: "@poc/events#SnapshotHoliday",
    },
  },
};
