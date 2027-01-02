import { hostUrl } from "./domain";

/**
 * Expenses, an External App admitted into the platform (ADR 0023). It deploys
 * from its own SST app, in `external/expenses/`, so the platform declares only
 * its URL, linked to the Shell for `appUrl("expenses")`. The URL is computed
 * by the hostname convention, as Payroll's is: its `devUrl` under `sst dev`,
 * its domain on `qa`, and none on a deployed stage without a domain, where
 * the Shell can't show it (ADR 0003). It creates no AWS resource.
 */
export const expenses = new sst.Linkable("Expenses", {
  properties: { url: hostUrl("expenses") },
});
