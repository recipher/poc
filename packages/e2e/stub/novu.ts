// The suite's Novu: the local Novu's `e2e` organisation (ADR 0022), kept
// apart from `npm run dev`'s `dev` one in the same instance. Global setup
// sets it up and writes its keys; these read them.

import { fileURLToPath } from "node:url";

import { localNovu } from "../../../infra/local-novu.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

export function e2eNovu() {
  return localNovu(root, "e2e");
}

export function novuLink(): Record<string, string> {
  return {
    SST_RESOURCE_Novu: JSON.stringify({
      ...e2eNovu(),
      type: "sst.sst.Linkable",
    }),
  };
}
