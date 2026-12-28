// The suite's FGA: the local OpenFGA's `e2e` store (ADR 0038), which
// global setup resets, with alice its one Administrator. `npm run e2e`
// writes its keys before Playwright reads its config.

import { fileURLToPath } from "node:url";

import { localFga } from "../../../infra/local-fga.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/** The e2e store's link properties, as `sst dev`'s `Fga` link has the dev store's. */
export function e2eFga() {
  return localFga(root, "e2e");
}

/**
 * Stands in for the `Fga` link, as `sst dev` gives it (the same
 * properties, from infra), but to the `e2e` store: `SST_RESOURCE_Fga`. Or for
 * a reader of its own, by its link's `name`, such as `InboxFga`.
 */
export function fgaLink(name = "Fga"): Record<string, string> {
  return {
    [`SST_RESOURCE_${name}`]: JSON.stringify({
      ...e2eFga(),
      type: "sst.sst.Linkable",
    }),
  };
}

/**
 * Stands in for the `FgaWriter` link, as `sst dev` gives it, but to the e2e
 * store: `SST_RESOURCE_FgaWriter`.
 */
export function fgaWriterLink(): Record<string, string> {
  return {
    SST_RESOURCE_FgaWriter: JSON.stringify({
      ...e2eFga(),
      type: "sst.sst.Linkable",
    }),
  };
}
