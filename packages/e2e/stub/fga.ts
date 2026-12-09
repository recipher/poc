// The suite's FGA: the local OpenFGA's `e2e` store (ADR 0038), which
// global setup resets, with alice its one Administrator. `npm run e2e`
// writes its keys before Playwright reads its config.

import { fileURLToPath } from "node:url";

import { localFga } from "../../../infra/local-fga.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Stands in for the `Fga` link, as `sst dev` gives it (the same
 * properties, from infra), but to the `e2e` store: `SST_RESOURCE_Fga`.
 */
export function fgaLink(): Record<string, string> {
  return {
    SST_RESOURCE_Fga: JSON.stringify({
      ...localFga(root, "e2e"),
      type: "sst.sst.Linkable",
    }),
  };
}
