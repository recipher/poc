import { hostUrl } from "./domain";

/**
 * Track, an External App admitted into the platform (ADRs 0023, 0065). It
 * deploys from its own SST app, in `external/track/`, so the platform
 * declares only its URL, linked to the Shell for `appUrl("track")`. The URL
 * is computed by the hostname convention, as Time's is: its `devUrl` under
 * `sst dev`, its domain on `qa`, and none on a deployed stage without a
 * domain, where the Shell can't show it (ADR 0003). It creates no AWS
 * resource.
 */
export const track = new sst.Linkable("Track", {
  properties: { url: hostUrl("track") },
});
