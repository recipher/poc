import { hostUrl } from "./domain";

/**
 * Files, an External App admitted into the platform (ADR 0023). It deploys
 * from its own SST app, in `external/files/`, so the platform declares only
 * its URL, linked to the Shell for `appUrl("files")` and to Home, for
 * its server to read from. The URL is computed by the hostname convention, as
 * Track's is: its `devUrl` under `sst dev`, its domain on `qa`, and none on
 * a deployed stage without a domain, where the Shell can't show it
 * (ADR 0003). It creates no AWS resource.
 */
export const files = new sst.Linkable("Files", {
  properties: { url: hostUrl("files") },
});
