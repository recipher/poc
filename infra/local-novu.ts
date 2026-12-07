// The `Novu` link's properties under `sst dev`. Free of SST's globals, so
// its test and e2e's stand-in links can import it.

import {
  keysFileName,
  novuLink,
  type Organisation,
  readKeys,
} from "@poc/inbox/novu/keys";
import path from "node:path";

/**
 * The `Novu` link's properties under `sst dev`: an organisation of the local
 * Novu (ADR 0022), `dev` by default, from the keys file `npm run novu:dev`
 * writes at the repo `root`. Without the file, stops with how to make it.
 */
export function localNovu(root: string, organisation: Organisation = "dev") {
  const file = path.join(root, keysFileName);
  const keys = readKeys(file);
  if (!keys) {
    throw new Error(
      `The local Novu has no keys file (${file}). Run \`npm run novu:dev\` to start and set it up, then try again.`,
    );
  }
  return novuLink(keys, organisation);
}
