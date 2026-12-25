import type { Migrations } from "@poc/db";

import * as createDashboard from "./2026120500_create_dashboard.ts";
import * as addCopies from "./2026120900_add_copies.ts";
import * as expandCopies from "./2026122500_expand_copies.ts";
import * as addPayRunCopiesCycleArchived from "./2026122501_add_pay_run_copies_cycle_archived.ts";
import * as dropDashboard from "./2026122600_drop_dashboard.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_dashboard": createDashboard,
  "2026120900_add_copies": addCopies,
  "2026122500_expand_copies": expandCopies,
  "2026122501_add_pay_run_copies_cycle_archived": addPayRunCopiesCycleArchived,
  "2026122600_drop_dashboard": dropDashboard,
};
