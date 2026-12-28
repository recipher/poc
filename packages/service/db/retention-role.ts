import type { DeleteRole } from "@poc/db";

/**
 * `service_retention`, which may only delete Page views (ADR 0037), as the
 * daily retention job and the erasure script do, since `service_app` never
 * deletes. Postgres lets it filter only on columns it may read, so it may
 * read when each Page view was received and whose it is, and nothing else.
 */
export const retentionRole: DeleteRole = {
  role: "service_retention",
  tables: {
    page_views: {
      select: ["received", "user_sub", "impersonator_sub"],
      delete: true,
    },
  },
};
