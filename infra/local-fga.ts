// The `Fga` link's properties under `sst dev`. Free of SST's globals, so
// its test and e2e can import it.

import type { FgaLink } from "@poc/fga";
import { keysFileName, readKeys, type StoreName } from "@poc/fga/keys";
import path from "node:path";

/**
 * The `Fga` link's properties under `sst dev`: a store of the local OpenFGA
 * (ADR 0038), `dev` by default, from the keys file `npm run fga:dev` writes
 * at the repo `root`. The local OpenFGA needs no credentials, so the link
 * has none. Without the file, stops with how to make it.
 */
export function localFga(root: string, store: StoreName = "dev"): FgaLink {
  const file = path.join(root, keysFileName);
  const keys = readKeys(file);
  if (!keys) {
    throw new Error(
      `The local OpenFGA has no keys file (${file}). Run \`npm run fga:dev\` to start and set it up, then try again.`,
    );
  }
  const { storeId, modelId } = keys.stores[store];
  return { apiUrl: keys.apiUrl, storeId, modelId };
}
