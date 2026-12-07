import { packageUrl } from "./domain";

/**
 * Holidays, the first External App, admitted into the platform (ADR 0023).
 * It deploys from its own SST app, in `external/holidays/`, so the platform
 * declares only its URL, linked to the Shell for `appUrl("holidays")`. The
 * URL is computed by the hostname convention: its `devUrl` under `sst dev`,
 * its domain on `qa`, and none on a deployed stage without a domain, where
 * the Shell can't show it (ADR 0003).
 */
export const holidays = new sst.Linkable("Holidays", {
  properties: { url: packageUrl("holidays") },
});
