// The suite's FGA: the local OpenFGA's `e2e` store (ADR 0038), kept apart
// from `npm run dev`'s `dev` one. `npm run e2e` runs `fga:dev` before
// Playwright starts, which writes the keys these read.

import { fileURLToPath } from "node:url";

import { localFga } from "../../../infra/local-fga.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Stands in for the `Fga` and `FgaWriter` links, as `sst dev` gives them
 * (the same properties, from infra), but to the `e2e` store:
 * `SST_RESOURCE_Fga` and `SST_RESOURCE_FgaWriter`.
 */
export function fgaLinks(): Record<string, string> {
  const link = JSON.stringify({
    ...localFga(root, "e2e"),
    type: "sst.sst.Linkable",
  });
  return { SST_RESOURCE_Fga: link, SST_RESOURCE_FgaWriter: link };
}
