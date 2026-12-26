import { hostUrl } from "./domain";

/**
 * Entities, an External App admitted into the platform (ADR 0023). It
 * deploys from its own SST app, in `external/entities/`, so the platform
 * declares only its URL, linked to the Shell for `appUrl("entities")` and to
 * Home, whose server reads from it (ADR 0107). The URL is computed by the
 * hostname convention, as Holidays' is: its `devUrl` under `sst dev`, its
 * domain on `qa`, and none on a deployed stage without a domain, where the
 * Shell can't show it (ADR 0003).
 */
export const entities = new sst.Linkable("Entities", {
  properties: { url: hostUrl("entities") },
});
