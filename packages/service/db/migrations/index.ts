import type { Migrations } from "@poc/db";

import * as createService from "./2026122000_create_service.ts";
import * as createPageViews from "./2026122100_create_page_views.ts";
import * as createSessionEnds from "./2026122200_create_session_ends.ts";
import * as indexPageViewsReceived from "./2026122300_index_page_views_received.ts";
import * as indexPageViewsUsers from "./2026122400_index_page_views_users.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026122000_create_service": createService,
  "2026122100_create_page_views": createPageViews,
  "2026122200_create_session_ends": createSessionEnds,
  "2026122300_index_page_views_received": indexPageViewsReceived,
  "2026122400_index_page_views_users": indexPageViewsUsers,
};
