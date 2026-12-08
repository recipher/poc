import type { Migrations } from "@poc/db";

import * as createService from "./2026122000_create_service.ts";
import * as createPageViews from "./2026122100_create_page_views.ts";
import * as createSessionEnds from "./2026122200_create_session_ends.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026122000_create_service": createService,
  "2026122100_create_page_views": createPageViews,
  "2026122200_create_session_ends": createSessionEnds,
};
