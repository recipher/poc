import { type AppSlug, appSlugs } from "@poc/chrome/apps";

import { auth } from "./auth.server.ts";

/** The Apps under Maintenance (ADR 0048), in the navigation's order. */
export async function shutApps(): Promise<AppSlug[]> {
  const shut = await auth.maintenance.apps();
  return appSlugs.filter((slug) => slug in shut);
}
