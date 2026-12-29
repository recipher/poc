// The suite's FGA: the local OpenFGA's `e2e` store (ADR 0038), which
// global setup resets, with alice its one Administrator. `npm run e2e`
// writes its keys before Playwright reads its config.

import { fileURLToPath } from "node:url";

import { localFga } from "../../../infra/local-fga.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

export function e2eFga() {
  return localFga(root, "e2e");
}

export function fgaLink(name = "Fga"): Record<string, string> {
  return {
    [`SST_RESOURCE_${name}`]: JSON.stringify({
      ...e2eFga(),
      type: "sst.sst.Linkable",
    }),
  };
}

export function fgaWriterLink(): Record<string, string> {
  return {
    SST_RESOURCE_FgaWriter: JSON.stringify({
      ...e2eFga(),
      type: "sst.sst.Linkable",
    }),
  };
}
