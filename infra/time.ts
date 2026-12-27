import { hostUrl } from "./domain";

/**
 * Time, an External App admitted into the platform (ADRs 0023, 0065). It
 * deploys from its own SST app, in `external/time/`, so the platform
 * declares only its URL, linked to the Shell for `appUrl("time")` and to
 * Home, whose server reads from it (ADR 0107). The URL is computed by the
 * hostname convention, as Entities' is: its `devUrl` under `sst dev`, its
 * domain on `qa`, and none on a deployed stage without a domain, where the Shell can't show it (ADR 0003).
 */
export const time = new sst.Linkable("Time", {
  properties: { url: hostUrl("time") },
});
