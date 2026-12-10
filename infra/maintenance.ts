// The Maintenance switch (ADR 0048): one SSM parameter per stage, under the
// platform's path, holding JSON. The deploy creates it empty and never
// changes its value (`ignoreChanges`), so no deploy turns Maintenance on or
// off: only `npm run maintenance` writes it. Every package's server reads it
// through `@poc/auth`, spreading `maintenanceServer` into its options
// (`maintenance.test.ts` holds every one to it).

import { maintenanceParameter, maintenanceReadActions } from "@poc/auth/infra";

const parameter = new aws.ssm.Parameter(
  "PlatformMaintenance",
  {
    name: maintenanceParameter($app.stage),
    type: "String",
    // Nothing under Maintenance.
    value: "{}",
  },
  { ignoreChanges: ["value"] },
);

/**
 * What a package's server needs to read the switch: the parameter's name, as
 * `POC_MAINTENANCE_PARAMETER`, and `ssm:GetParameter` on it. An environment
 * variable and a grant rather than a link, so `@poc/auth` finds it without
 * each package passing it through.
 */
export const maintenanceServer = {
  environment: { POC_MAINTENANCE_PARAMETER: parameter.name },
  permissions: [
    { actions: maintenanceReadActions, resources: [parameter.arn] },
  ],
};
