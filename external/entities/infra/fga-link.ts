// The `EntitiesFga` and `EntitiesFgaWriter` links' properties, in `@poc/fga`'s `FgaLink` shape:
// where Entities asks FGA, and as whom (ADR 0036). Free of SST's globals, so
// its test can import it.

import path from "node:path";

import type { PlatformFga } from "@poc/auth/infra";
import type { FgaLink } from "@poc/fga";
import { keysFileName, readKeys } from "@poc/fga/keys";

/**
 * Under `sst dev` (Shell mode and Isolation): the local OpenFGA's `dev`
 * store, the one the platform's own servers ask, from the keys file the
 * platform's `npm run fga:dev` writes at its checkout's root, `platform`.
 * The local OpenFGA needs no credentials. Without the file, stops with how
 * to make it.
 */
export function localFgaLink(platform: string): FgaLink {
  const file = path.join(platform, keysFileName);
  const keys = readKeys(file);
  if (!keys) {
    throw new Error(
      `The platform's local OpenFGA has no keys file (${file}): run \`npm run fga:dev\` (or \`npm run dev\`) in the platform's checkout first.`,
    );
  }
  const { storeId, modelId } = keys.stores.dev;
  return { apiUrl: keys.apiUrl, storeId, modelId };
}

/**
 * On a deployed stage: the platform's Auth0 FGA store and the model its
 * deploy pinned, as published under `/poc/<stage>/platform/fga/…`, asked
 * or written, as the client of Entities' own whose credentials these are.
 */
export function deployedFgaLink({
  platform,
  clientId,
  clientSecret,
}: {
  platform: PlatformFga;
  clientId: string;
  clientSecret: string;
}): FgaLink {
  return {
    apiUrl: platform.apiUrl,
    storeId: platform.storeId,
    modelId: platform.modelId,
    credentials: { issuer: platform.issuer, clientId, clientSecret },
  };
}
