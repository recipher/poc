import { payrollUrl } from "./unmigrated";

/**
 * Payroll, the first Unmigrated Application (ADR 0041): the Shell's sidebar
 * lists it, and choosing it leaves the Shell for its address on this stage.
 * Linked to the Shell only. A `Linkable` creates no AWS resource.
 */
export const payroll = new sst.Linkable("Payroll", {
  properties: { url: payrollUrl({ dev: $dev, stage: $app.stage }) },
});
