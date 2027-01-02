import { hostUrl } from "./domain";

/**
 * Payroll, an External App admitted into the platform (ADR 0023), in place of
 * the Unmigrated Application that had its slug (ADR 0041). It deploys from
 * its own SST app, in `external/payroll/`, so the platform declares only its
 * URL, linked to the Shell for `appUrl("payroll")`. The URL is computed by
 * the hostname convention, as Track's is: its `devUrl` under `sst dev`, its
 * domain on `qa`, and none on a deployed stage without a domain, where the
 * Shell can't show it (ADR 0003). It creates no AWS resource.
 */
export const payroll = new sst.Linkable("Payroll", {
  properties: { url: hostUrl("payroll") },
});
