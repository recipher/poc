import { maintenancePage } from "@poc/chrome/maintenance";

import { type MaintenanceEntry, maintenanceReader } from "../maintenance";
import type { AuthOptions } from "./auth";
import { capabilities } from "./role";

/**
 * The first step of a package's middleware (ADR 0048), before sign-in:
 * under Maintenance, the response every request gets, whatever it's for;
 * otherwise undefined, and the request goes on. It needs nothing but the
 * switch: no Auth0, FGA, Session or database, so no one gets past it,
 * Administrators included. The Shell is shut by the suite's entry only;
 * an App by the suite's or its own, `name`.
 */
export function maintenanceStep({
  name,
  role,
  maintenance = maintenanceReader(),
}: Pick<AuthOptions, "name" | "role" | "maintenance">) {
  const own = capabilities(role).maintenance === "own";
  return async (): Promise<Response | undefined> => {
    const suite = await maintenance.shell();
    if (suite) return closed(suite, undefined, maintenance.local);
    const entry = own ? await maintenance.app(name) : undefined;
    return entry && closed(entry, name, maintenance.local);
  };
}

/**
 * 503 with the maintenance page for `slug`, or the whole suite without
 * one, and `Retry-After` until `until`, when it's given and still ahead.
 * `local`: `POC_MAINTENANCE` shut it, which the page says.
 */
function closed(entry: MaintenanceEntry, slug?: string, local = false) {
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  const until = entry.until ? Date.parse(entry.until) : NaN;
  const seconds = Math.ceil((until - Date.now()) / 1000);
  if (seconds > 0) headers.set("Retry-After", String(seconds));
  return new Response(maintenancePage({ ...entry, slug, local }), {
    status: 503,
    headers,
  });
}
