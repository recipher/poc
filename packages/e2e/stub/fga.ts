// The suite's FGA: the local OpenFGA's `e2e` store (ADR 0038), which
// `npm run e2e` sets up, and global setup empties, before the servers read
// its keys.

import { fileURLToPath } from "node:url";

import { localFga } from "../../../infra/local-fga.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/** The e2e store's link properties, as `sst dev`'s `Fga` link has the dev store's. */
export function e2eFga() {
  return localFga(root, "e2e");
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
